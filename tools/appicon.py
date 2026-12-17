"""
產生手機桌面的 App 圖示（PWA，SPEC 附錄第 62、124 點）：web/icons/ 下的 PNG。
圖案用去背團徽（site/assets/emblem-mark.png，只有三角形、不含「崇善童軍團」字），米色底（和 manifest 的 background_color 一樣）。
iPhone 的圖示不能透明（透明處會變黑），所以四張都是不透明的 PNG。
團徽原圖只有 200×176，放大到 512 會略糊；之後有更清楚的原檔，換掉 emblem-mark.png 再跑一次即可。
用法：python3 tools/appicon.py（需要 Pillow）。跑完要把 web/sw.js 的 VERSION 加 1，並執行 npm run build（favicon.ico 由 192 圖示產生）。
"""
import os
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC = os.path.join(ROOT, 'site', 'assets', 'emblem-mark.png')
OUT = os.path.join(ROOT, 'web', 'icons')
BG = (246, 240, 226, 255)  # #f6f0e2

# [檔名, 邊長, 團徽寬度佔畫面的比例]；maskable 圖示四周會被裁成圓形或圓角，團徽要小一點
ICONS = [('icon-192.png', 192, 0.82), ('icon-512.png', 512, 0.82), ('maskable-512.png', 512, 0.62), ('apple-touch-icon.png', 180, 0.80)]

mark = Image.open(SRC).convert('RGBA')
mark = mark.crop(mark.getbbox())
for name, size, ratio in ICONS:
    bg = Image.new('RGBA', (size, size), BG)
    w = round(size * ratio)
    h = round(mark.height * w / mark.width)
    m = mark.resize((w, h), Image.LANCZOS)
    # 三角形看起來重心偏下，往上提一點
    bg.alpha_composite(m, ((size - w) // 2, (size - h) // 2 - round(size * 0.02)))
    bg.convert('RGB').save(os.path.join(OUT, name), optimize=True)
print('已產生 web/icons/ 下的 App 圖示')
