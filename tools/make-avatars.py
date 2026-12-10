# 工牌头像图集：把十张 1:1 的头像原图（01.png … 10.png，顺序 = config.js 里 HEROES 的顺序）
# 裁成 340×408 的竖幅，拼成 5×2 的图集 src/avatars.jpg（构建时转成 data URI 写进 dist/avatars.js）。
# 用法：python3 tools/make-avatars.py <放着 01.png…10.png 的目录>      （原图在画布的「工牌头像-原图」文件夹里，按编号改名即可）
import sys, os
from PIL import Image
src = sys.argv[1]
CW, CH = 340, 408
sheet = Image.new('RGB', (CW * 5, CH * 2), (10, 16, 26))
for i in range(10):
    im = Image.open(os.path.join(src, '%02d.png' % (i + 1))).convert('RGB')
    w, h = im.size
    cw = int(h * CW / CH)
    x0 = (w - cw) // 2
    sheet.paste(im.crop((x0, 0, x0 + cw, h)).resize((CW, CH), Image.LANCZOS), ((i % 5) * CW, (i // 5) * CH))
sheet.save('src/avatars.jpg', quality=80, optimize=True)
print('src/avatars.jpg', os.path.getsize('src/avatars.jpg'), 'bytes')
