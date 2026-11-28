"""把 narration-texts.json 的每一段旁白用 Gemini 語音產成 m4a，放 public/audio/v1/<雜湊>.m4a，並寫 public/audio/manifest.json。
可中斷續跑（已有的檔案跳過）。金鑰由 video-studio 從專案檔即時讀取，不印出、不複製、不進網站。
用法：
  node scripts/export-narration.mjs                       先匯出要念的文字
  python -X utf8 scripts/build-narration.py [--limit N] [--voice Leda] [--workers 3]
聲音換了要整批重產：--voice 後加 --force。檔名（雜湊）由 export-narration.mjs 用網站自己的 speak.js hashText 算好，這裡直接用。"""
import argparse
import json
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT.parents[1] / "tools" / "video-studio"))
from vstudio.steps.voice import _gemini_tts, polish_wav  # noqa: E402

STYLE = "用溫暖親切的語氣，像在帶小朋友參觀，笑著說，放慢"
OUT = ROOT / "public" / "audio" / "v1"
MANIFEST = ROOT / "public" / "audio" / "manifest.json"


def make(item, voice, force):
    out = OUT / f"{item['key']}.m4a"
    if out.exists() and out.stat().st_size > 1000 and not force:
        return item["key"], "有了"
    wav = Path(tempfile.gettempdir()) / f"zoo-nar-{item['key']}.wav"
    last = None
    for n in range(5):
        try:
            _gemini_tts(item["say"], voice, STYLE, wav)
            try:
                polish_wav(wav)
            except Exception:  # noqa: BLE001  修音失敗不影響使用
                pass
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-ac", "1", "-ar", "24000", "-c:a", "aac", "-b:a", "40k", "-movflags", "+faststart", str(out)], check=True)
            wav.unlink(missing_ok=True)
            return item["key"], "新做"
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(15 * (n + 1))
    return item["key"], f"失敗：{last}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--voice", default="Leda")
    ap.add_argument("--workers", type=int, default=3)
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()
    items = json.loads((ROOT / "scripts" / "narration-texts.json").read_text(encoding="utf8"))
    if args.limit:
        items = items[: args.limit]
    OUT.mkdir(parents=True, exist_ok=True)
    done = fail = 0
    with ThreadPoolExecutor(args.workers) as ex:
        futs = [ex.submit(make, it, args.voice, args.force) for it in items]
        for i, f in enumerate(as_completed(futs), 1):
            key, st = f.result()
            if st.startswith("失敗"):
                fail += 1
                print(i, len(items), key, st, flush=True)
            else:
                done += 1
            if i % 20 == 0:
                print(f"進度 {i}/{len(items)}（失敗 {fail}）", flush=True)
    have = sorted(p.stem for p in OUT.glob("*.m4a") if p.stat().st_size > 1000)
    MANIFEST.write_text(json.dumps({"voice": args.voice, "keys": have}, ensure_ascii=False), encoding="utf8")
    mb = sum(p.stat().st_size for p in OUT.glob("*.m4a")) / 1e6
    print(f"完成：音檔 {len(have)} 個，{mb:.1f} MB，失敗 {fail}；聲音 {args.voice}")


if __name__ == "__main__":
    main()
