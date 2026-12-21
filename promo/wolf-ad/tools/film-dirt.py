#!/usr/bin/env python3
"""طبقة «فيلم قديم»: خدوش عمودية وغبار وشعيرات، رمادي (128 = بدون تأثير) لدمجها بـ blend=overlay.
التشغيل: python3 film-dirt.py <ملف الإخراج.mp4> <المدة بالثواني> [seed]
"""
import subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT, DUR = sys.argv[1], float(sys.argv[2])
rng = np.random.default_rng(int(sys.argv[3]) if len(sys.argv) > 3 else 5)
W, H, FPS = 540, 960, 30   # تنرسم بنص الدقة وتتكبّر (الخدوش تطلع ناعمة مثل الفيلم)
N = int(round(DUR * FPS))
ff = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                       '-vf', 'scale=1080:1920:flags=bicubic', '-c:v', 'libx264', '-crf', '10', '-preset', 'medium', '-pix_fmt', 'yuv420p', OUT], stdin=subprocess.PIPE)
scr = []  # خدوش مستمرة: [x, عمر, لون, عرض, سرعة, y0, y1]
for f in range(N):
    im = Image.new('L', (W, H), 128); d = ImageDraw.Draw(im)
    if rng.random() < .07 and len(scr) < 3:
        y0 = 0 if rng.random() < .6 else rng.uniform(0, H * .5)
        scr.append([rng.uniform(20, W - 20), int(rng.integers(8, 45)), int(rng.choice([215, 230, 60])), rng.choice([1, 1, 2]), rng.uniform(-.6, .6), y0, rng.uniform(H * .5, H) if y0 else H])
    for s in scr:
        if rng.random() < .85:  # ترمش
            x = s[0] + rng.normal(0, .5)
            d.line([(x, s[5]), (x + rng.normal(0, 1.5), s[6])], fill=s[2], width=s[3])
        s[0] += s[4]; s[1] -= 1
    scr = [s for s in scr if s[1] > 0]
    for _ in range(int(rng.poisson(2.2))):  # غبار
        x, y, r = rng.uniform(0, W), rng.uniform(0, H), rng.uniform(.6, 2.6)
        c = int(rng.choice([25, 40, 210])); d.ellipse([x - r, y - r * rng.uniform(.6, 1.4), x + r, y + r], fill=c)
    if rng.random() < .05:  # شعرة
        x, y = rng.uniform(0, W), rng.uniform(0, H); pts = [(x, y)]
        for _ in range(8): x += rng.normal(0, 4); y += rng.normal(3, 3); pts.append((x, y))
        d.line(pts, fill=35, width=1)
    im = im.filter(ImageFilter.GaussianBlur(.5))
    ff.stdin.write(im.tobytes())
ff.stdin.close(); ff.wait()
print('dirt', OUT, N, 'frames')
