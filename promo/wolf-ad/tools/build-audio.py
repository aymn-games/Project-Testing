#!/usr/bin/env python3
"""صوت الإعلان: صوت البنت أول 4 ث (بدون موسيقى)، وبعدها التعليق مع موسيقى خفيفة تتكرر بنعومة.

- التعليق: الصمت اللي أطول من GAP بين الجمل ينقص لـ GAP، وبعدها atempo (أسرع بدون تغيير طبقة الصوت).
- الموسيقى: الجزء المفيد (1.3–13.7 ث) يتكرر بتداخل ناعم (acrossfade)، وصوتها خفيف تحت التعليق.
- يطبع توقيت كل جملة بالفيديو النهائي (للمونتاج) ويكتبه بـ timeline.json.

التشغيل: python3 build-audio.py <مجلد الإخراج>
"""
import json, os, subprocess, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
A = os.path.join(HERE, '..', 'assets')
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
SR = 48000
GAP = .30          # أقصى صمت بين الجمل بعد التقصير
TEMPO = 1.07       # تسريع التعليق
MUSIC_VOL = .20    # الموسيقى تحت التعليق
GIRL_END = 4.14    # طول مقطع البنت
TAIL = 2.3         # بعد آخر كلمة (الخاتمة تبقى على الشاشة)


def load(path, sr=SR, ch=1):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-vn', '-ac', str(ch), '-ar', str(sr), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    a = np.frombuffer(raw, np.float32)
    return a.reshape(-1, ch) if ch > 1 else a


def save(path, a, sr=SR):
    a = np.clip(a, -1, 1).astype(np.float32)
    ch = 1 if a.ndim == 1 else a.shape[1]
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(sr), '-ac', str(ch), '-i', '-', '-c:a', 'pcm_s24le', path], input=a.tobytes(), check=True)


def silences(path, db=-35, d=.25):
    err = subprocess.run(['ffmpeg', '-hide_banner', '-i', path, '-af', f'silencedetect=n={db}dB:d={d}', '-f', 'null', '-'], capture_output=True, text=True).stderr
    s, out = None, []
    for line in err.splitlines():
        if 'silence_start' in line: s = float(line.split('silence_start:')[1])
        if 'silence_end' in line and s is not None: out.append((s, float(line.split('silence_end:')[1].split('|')[0]))); s = None
    return out


# ---------------------------------------------------------------- التعليق
vo_path = os.path.join(A, 'voiceover.wav')
vo = load(vo_path)
dur = len(vo) / SR
sil = [(s, e) for s, e in silences(vo_path) if e - s > GAP and e < dur - .05]
# الأجزاء الباقية: كل صمت طويل ينقص من نصه
keep, t = [], 0.0
for s, e in sil:
    mid = (s + e) / 2
    keep.append((t, mid - GAP / 2)); t = mid + GAP / 2
keep.append((t, dur))
fade = int(.012 * SR)
parts = []
for a, b in keep:
    seg = vo[int(a * SR):int(b * SR)].copy()
    seg[:fade] *= np.linspace(0, 1, fade); seg[-fade:] *= np.linspace(1, 0, fade)
    parts.append(seg)
tight = np.concatenate(parts)
removed = dur - len(tight) / SR
save(os.path.join(OUT, 'vo-tight.wav'), tight)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', os.path.join(OUT, 'vo-tight.wav'), '-af', f'atempo={TEMPO}', '-ar', str(SR), '-c:a', 'pcm_s24le', os.path.join(OUT, 'vo-fast.wav')], check=True)
vo_fast = load(os.path.join(OUT, 'vo-fast.wav'))


def map_time(x):
    """وقت بالتعليق الأصلي ← وقت بالفيديو النهائي"""
    shift = 0.0
    for (a, b), (a2, _) in zip(keep, keep[1:]):
        if x >= a2: shift += a2 - b
    return GIRL_END + (x - shift) / TEMPO


# الجمل (من BRIEF.md)
LINES = [(0.0, 3.4, 'تذكرون هاللعبة؟'), (3.9, 7.0, 'رجعناها لكم'), (7.7, 10.2, 'كل لاعب يختار لون'), (10.8, 14.3, 'الذيب هو المذيع'),
         (14.9, 20.8, 'ينطلقون في المضمار'), (21.5, 23.4, 'اللي يوصل ينجو'), (23.8, 26.6, 'اللي يمسكه الذيب'), (27.2, 28.8, 'جربوها الآن'), (29.3, 31.17, 'منك وفيك')]
timeline = [{'line': n, 'start': round(map_time(a), 3), 'end': round(map_time(b), 3)} for a, b, n in LINES]

# ---------------------------------------------------------------- البنت
girl = load(os.path.join(A, 'girl-singing.mov'), ch=2)[:int(GIRL_END * SR)].copy()
gf = int(.06 * SR); girl[-gf:] *= np.linspace(1, 0, gf)[:, None]

# ---------------------------------------------------------------- الموسيقى (تكرار ناعم)
vo_len = len(vo_fast) / SR
total = GIRL_END + vo_len + TAIL
need = total - GIRL_END + .3
music_src = os.path.join(A, 'background-music.mp4')
XF = 1.6
seg_s, seg_e = 1.3, 13.7
n = int(np.ceil((need - XF) / (seg_e - seg_s - XF))) + 1
ins, flt = [], []
for i in range(n):
    ins += ['-ss', str(seg_s), '-t', str(seg_e - seg_s), '-i', music_src]
chain = '[0:a]anull[m0];'
for i in range(1, n):
    chain += f'[m{i-1}][{i}:a]acrossfade=d={XF}:c1=qsin:c2=qsin[m{i}];'
chain += f'[m{n-1}]atrim=0:{need},asetpts=N/SR/TB[out]'
subprocess.run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', chain, '-map', '[out]', '-ar', str(SR), '-ac', '2', '-c:a', 'pcm_s24le', os.path.join(OUT, 'music-loop.wav')], check=True)
music = load(os.path.join(OUT, 'music-loop.wav'), ch=2)

# ---------------------------------------------------------------- الميكس
N = int(total * SR)
mix = np.zeros((N, 2), np.float32)
mix[:len(girl)] += girl
o = int(GIRL_END * SR)
mix[o:o + len(vo_fast)] += vo_fast[:, None] * 1.0
m = music[:N - o] * MUSIC_VOL
fi, fo = int(.5 * SR), int(1.2 * SR)
m[:fi] *= np.linspace(0, 1, fi)[:, None]; m[-fo:] *= np.linspace(1, 0, fo)[:, None]
mix[o:o + len(m)] += m
peak = np.abs(mix).max()
if peak > .97: mix *= .97 / peak
save(os.path.join(OUT, 'mix-raw.wav'), mix)
# مستوى صوت نهائي مناسب للسوشال (-14 LUFS تقريباً)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', os.path.join(OUT, 'mix-raw.wav'), '-af', 'loudnorm=I=-14:TP=-1.0:LRA=11', '-ar', str(SR), '-c:a', 'pcm_s24le', os.path.join(OUT, 'mix.wav')], check=True)

info = {'total': round(total, 3), 'girl_end': GIRL_END, 'vo_removed_silence': round(removed, 3), 'tempo': TEMPO, 'lines': timeline}
json.dump(info, open(os.path.join(OUT, 'timeline.json'), 'w'), ensure_ascii=False, indent=1)
print(json.dumps(info, ensure_ascii=False, indent=1))
