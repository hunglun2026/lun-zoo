"""把 圖片/2026-11-29/cards/NN_<館區>.png 縮成 public/img/walk/card-<館區>.webp（512 見方）。"""
import sys, pathlib
from PIL import Image
src = pathlib.Path(__file__).resolve().parent.parent / "圖片" / "2026-11-29" / "cards"
out = pathlib.Path(__file__).resolve().parent.parent / "public" / "img" / "walk"
out.mkdir(parents=True, exist_ok=True)
for f in sorted(src.glob("[0-9][0-9]_*.png")):
    key = f.stem.split("_", 1)[1]
    im = Image.open(f).convert("RGB").resize((512, 512), Image.LANCZOS)
    im.save(out / f"card-{key}.webp", quality=82, method=6)
    print(key, (out / f"card-{key}.webp").stat().st_size)

for f in sorted(src.glob("scene_*.png")):  # 載入畫面用的場景圖，1024 見方
    im = Image.open(f).convert("RGB").resize((1024, 1024), Image.LANCZOS)
    n = f.stem.replace("_", "-")
    im.save(out / (n + ".webp"), quality=78, method=6)
    print(n, (out / (n + ".webp")).stat().st_size)
