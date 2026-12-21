# cuts the leaf out of a render made by ruutu.mjs, rim included, with its rounded corners: <render.png> ...
from PIL import Image, ImageDraw
import json, sys
for f in sys.argv[1:]:
    n = f[:-4]
    v = json.load(open(n + '.json')); im = Image.open(f).convert('RGBA'); k = v['dsf']
    x0 = (v['ox'] - 2.2 * v['s']) * k; y0 = (v['oy'] - 2.2 * v['s']) * k; x1 = (v['ox'] + 102.2 * v['s']) * k; y1 = (v['oy'] + 162.2 * v['s']) * k
    c = im.crop((round(x0), round(y0), round(x1), round(y1)))
    m = Image.new('L', c.size, 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, c.width - 1, c.height - 1), radius=round(11.2 * v['s'] * k), fill=255)
    c.putalpha(m); c.save(n + '-leikattu.png')
