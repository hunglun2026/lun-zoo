"""自然語音樣本：用 video-studio 的 Gemini TTS（金鑰由它從專案檔即時讀取，不印出、不複製）產 3 個聲音的樣本，放 音檔/樣本/ 給 Steve 試聽。
用法：python -X utf8 scripts/make-voice-sample.py
網站不能放金鑰，正式做法是離線預先產好每個館區與動物的旁白，放成靜態音檔。"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "tools" / "video-studio"))
from vstudio.steps.voice import _gemini_tts  # noqa: E402

TEXT = "歡迎來到企鵝館。企鵝不會飛，可是牠們在水裡游得很快，像在天空裡飛一樣。你看，牠們的肚子是白色的，背是黑色的，這樣在水裡就不容易被發現。"
STYLE = "用溫暖親切的語氣，像在帶小朋友參觀，笑著說，放慢"
OUT = ROOT / "音檔" / "樣本"
OUT.mkdir(parents=True, exist_ok=True)
for voice in ["Leda", "Aoede", "Puck"]:
    f = OUT / f"企鵝館-{voice}.wav"
    _gemini_tts(TEXT, voice, STYLE, f)
    print("完成", f, f.stat().st_size // 1024, "KB")
