#!/usr/bin/env python3
"""المونتاج النهائي: لقطات من إطارات التصوير على توقيت جمل التعليق، وفلتر فيلم قديم، والصوت.

التشغيل: python3 edit.py <مجلد العمل> <ملف الفيديو النهائي>
مجلد العمل فيه: intro/ (shoot-intro.js) و game/ و lobby/ (shoot-game.js) و audio/mix.wav (build-audio.py) و dirt.mp4 (film-dirt.py)
و overlay/ (shoot-overlay.js): كلام التعليق والخاتمة، PNG شفاف بطول الفيديو كامل
"""
import json, os, subprocess, sys

WORK, OUT = sys.argv[1], sys.argv[2]
FPS = 30
XF = 10  # إطارات الانتقال الناعم من مشهد البداية للعبة

# (المجلد، أول إطار، عدد الإطارات) — الأوقات بالتعليق من audio/timeline.json
INTRO = ('intro', 0, 171 + XF)          # 0–5.70 ث: صوت البنت ثم «تذكرون هاللعبة؟»
GAME = [
    ('game', 362, 46),    # 5.70–7.22  الذيب يعوي تحت القمر (نهاية الجملة الأولى)
    ('lobby', 25, 87),    # 7.22–10.12 «رجعناها لكم في ألعاب أيمن»: اللوبي واللاعبين يدخلون
    ('game', 195, 81),    # 10.12–12.83 «كل لاعب يختار لون ويتخبى وراه بالشات»
    ('game', 640, 34),    # 12.83–16.38 «والذيب هو المذيع…»: الذيب عند الباب
    ('game', 925, 36),    #   «أنا الذيب باكلكم»
    ('game', 1250, 36),   #   الذيب يختار الأحمر
    ('game', 1525, 40),   # 16.38–22.27 «ينطلقون في المضمار وبالتكبيس…»: اهرب!
    ('game', 1575, 30),
    ('game', 1645, 50),   #   الذيب وراهم
    ('game', 1845, 30),
    ('game', 1955, 27),
    ('game', 2010, 35),   # 22.27–24.14 «اللي يوصل لنقطة البداية ينجو»
    ('game', 2052, 21),
    ('game', 1712, 79),   # 24.14–26.76 «واللي يمسكه الذيب يروح فيها»
    ('game', 2150, 50),   # 26.76–28.44 «جربوها الآن في ألعاب أيمن»: أكلهم الذيب
    ('game', 2240, 0),    # 28.44–النهاية «ألعاب أيمن… منك وفيك»: الفايز، يتغبّش وتطلع الخاتمة (الطول من الصوت)
]
END_AT = 28.30  # الشاشة تبدأ تتغبّش (نفس END.at بـ scenes/overlay.html تقريباً)
AUDIO_LEN = json.load(open(os.path.join(WORK, 'audio', 'timeline.json')))['total']
_t = round(AUDIO_LEN * FPS)
GAME[-1] = (GAME[-1][0], GAME[-1][1], _t - (INTRO[2] - XF) - sum(x[2] for x in GAME[:-1]))
STRONG = ("hue=s=0.45,colorbalance=rs=.10:gs=.02:bs=-.10:rm=.10:gm=.03:bm=-.12:rh=.06:gh=.02:bh=-.08,"
          "curves=all='0/0.08 0.45/0.53 1/0.97',vignette=angle=PI/6.5,"
          "eq=brightness='0.018*sin(t*37)*sin(t*13.7)':eval=frame,noise=alls=16:allf=t+u")
LIGHT = ("hue=s=0.8,colorbalance=rs=.04:bs=-.05:rm=.05:bm=-.06:bh=-.04,curves=all='0/0.035 1/0.97',"
         "vignette=angle=PI/6,eq=brightness='0.008*sin(t*37)*sin(t*13.7)':eval=frame,noise=alls=7:allf=t+u")

ins, fc = [], []
def src(d, a, n):
    ins.extend(['-framerate', str(FPS), '-start_number', str(a), '-i', os.path.join(WORK, d, 'f%05d.jpg')])
    i = len([x for x in ins if x == '-i']) - 1
    fc.append(f'[{i}:v]trim=end_frame={n},setpts=PTS-STARTPTS,format=yuv444p[s{i}]')
    return f'[s{i}]'

li = src(*INTRO)
g = [src(*s) for s in GAME]
n_game = sum(s[2] for s in GAME)
total = INTRO[2] - XF + n_game
ins.extend(['-i', os.path.join(WORK, 'dirt.mp4')]); di = len([x for x in ins if x == '-i']) - 1
ins.extend(['-i', os.path.join(WORK, 'audio', 'mix.wav')]); ai = di + 1
ins.extend(['-framerate', str(FPS), '-i', os.path.join(WORK, 'overlay', 'f%05d.png')]); oi = ai + 1

fc.append(f'[{di}:v]format=gbrp,split[d1][d2]')
fc.append(f'[d1]trim=end_frame={INTRO[2]},setpts=PTS-STARTPTS[di]')
fc.append(f'[d2]trim=start_frame={INTRO[2]}:end_frame={INTRO[2] + n_game},setpts=PTS-STARTPTS[dg]')
fc.append(f'{li}{STRONG},format=gbrp[ig];[ig][di]blend=all_mode=overlay:all_opacity=0.65,format=yuv444p,fps=30,settb=1/30[iv]')
fc.append(f'{"".join(g)}concat=n={len(g)}:v=1:a=0,{LIGHT},format=gbrp[gg];[gg][dg]blend=all_mode=overlay:all_opacity=0.3,format=yuv444p,fps=30,settb=1/30[gv]')
off = (INTRO[2] - XF) / FPS
fade_at = total / FPS - .6
fc.append(f'[iv][gv]xfade=transition=fade:duration={XF / FPS:.3f}:offset={off:.3f},split[b0][b1]')
# الخاتمة: نسخة مغبّشة وأغمق تظهر تدريجياً فوق المشهد
fc.append(f'[b1]gblur=sigma=26:steps=3,eq=brightness=-0.10:saturation=0.75,format=yuva444p,fade=t=in:st={END_AT}:d=0.45:alpha=1[bb]')
fc.append(f'[b0][bb]overlay=shortest=1[bv]')
# كلام التعليق والخاتمة (شعار، كتابة، العلم) فوق الكل
fc.append(f'[{oi}:v]format=rgba,setpts=PTS-STARTPTS[ov];[bv][ov]overlay=shortest=1,fade=t=out:st={fade_at:.3f}:d=0.6,format=yuv420p,setsar=1[v]')

# ترميز بمرحلتين بمعدل ثابت عالي (حبيبات الفيلم تاكل البتات بـ crf، فالملف يطلع ضخم)
BITRATE = '14M'
lab = os.path.join(os.path.dirname(os.path.abspath(OUT)), 'x264-2pass')
pre = os.path.join(os.path.dirname(os.path.abspath(OUT)), 'pre.mkv')
print('total', total, 'frames =', round(total / FPS, 3), 's')
# المرحلة 0: الفلاتر مرة وحدة لملف وسيط بدون فقد تقريباً
subprocess.run(['ffmpeg', '-v', 'error', '-stats', '-y', *ins, '-filter_complex', ';'.join(fc), '-map', '[v]', '-map', f'{ai}:a',
                '-c:v', 'libx264', '-preset', 'veryfast', '-qp', '0', '-c:a', 'pcm_s24le', '-shortest', pre], check=True)
common = ['-c:v', 'libx264', '-preset', 'slow', '-b:v', BITRATE, '-maxrate', '20M', '-bufsize', '28M', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
          '-r', str(FPS), '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-passlogfile', lab]
subprocess.run(['ffmpeg', '-v', 'error', '-stats', '-y', '-i', pre, *common, '-pass', '1', '-an', '-f', 'null', '-'], check=True)
subprocess.run(['ffmpeg', '-v', 'error', '-stats', '-y', '-i', pre, *common, '-pass', '2', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000',
                '-movflags', '+faststart', OUT], check=True)
for f in os.listdir(os.path.dirname(lab)):
    if f.startswith('x264-2pass'): os.remove(os.path.join(os.path.dirname(lab), f))
os.remove(pre)
