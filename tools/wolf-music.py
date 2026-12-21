"""موسيقى ومؤثرات «أنا الذيب باكلكم» — كلها مؤلفة بالكود (بدون عينات ولا حقوق غير).
python tools/wolf-music.py games/wolf/audio
مازورات الأغنية bar_* طولها 4 ضربات (120) وفيها ذيل صدى، فتنجدول ورا بعض بأي ترتيب. الحلقات *_loop
فيها نص ثانية قبل وبعد عشان التكرار ما ينقطع (loopStart = 0.5)."""
import sys, os, numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, fftconvolve
SR = 44100; R = np.random.default_rng(7)
N = {n: i for i, n in enumerate(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])}
def hz(n): return 440 * 2 ** ((N[n[:-1]] + 12 * (int(n[-1]) + 1) - 69) / 12)
def T(d): return np.arange(int(SR * d)) / SR
def filt(x, kind, f): return sosfilt(butter(2, f, kind, fs=SR, output='sos'), x)
def pluck(f, d=.9, br=.5, g=1):                       # قانون / بيتزيكاتو (Karplus-Strong)
    n = int(SR / f); b = R.uniform(-1, 1, n); b = np.convolve(np.r_[b, b], np.ones(int(2 + (1 - br) * 12)) / int(2 + (1 - br) * 12), 'same')[:n]
    out = np.zeros(int(SR * d)); 
    for i in range(0, len(out), n):
        s = out[i:i + n]; s[:] = b[:len(s)]; b = .5 * (b + np.roll(b, 1)) * (.985 if f < 200 else .992)
    return g * out * np.minimum(1, (len(out) - np.arange(len(out))) / 800)
def marimba(f, d=.5, g=1): t = T(d); return g * (np.sin(2 * np.pi * f * t) * np.exp(-t * 8) + .35 * np.sin(2 * np.pi * f * 3.93 * t) * np.exp(-t * 22) + .1 * np.sin(2 * np.pi * f * 9.2 * t) * np.exp(-t * 45))
def bass(f, d=.5, g=1): t = T(d); return g * np.tanh(1.6 * (np.sin(2 * np.pi * f * t) + .4 * np.sin(4 * np.pi * f * t) * np.exp(-t * 9))) * np.exp(-t * 3.2) * np.minimum(1, (d - t) / .03)
def reed(f, d, g=1):                                  # مزمار ناعم
    t = T(d); v = 1 + .006 * np.sin(2 * np.pi * 5.5 * t) * np.minimum(1, t / .2); ph = 2 * np.pi * np.cumsum(f * v) / SR
    return g * sum(np.sin(k * ph) / k ** 1.3 for k in (1, 3, 5, 7)) * np.minimum(1, t / .025) * np.minimum(1, (d - t) / .06)
def dum(g=1): t = T(.4); return g * np.sin(2 * np.pi * (62 * t + 7 * (1 - np.exp(-t * 28)))) * np.exp(-t * 9)
def tek(g=1): t = T(.16); return g * (.6 * filt(R.standard_normal(len(t)), 'band', [1800, 5200]) * np.exp(-t * 42) + .5 * np.sin(2 * np.pi * 410 * t) * np.exp(-t * 38))
def clap(g=1):
    t = T(.22); x = filt(R.standard_normal(len(t)), 'band', [900, 2900]); e = sum((t >= o) * np.exp(-np.maximum(0, t - o) * (90 if o < .02 else 24)) for o in (0, .009, .02)); return g * x * e * .5
def shak(g=1): t = T(.07); return g * filt(R.standard_normal(len(t)), 'high', 6000) * np.sin(np.pi * t / .07) ** 2 * .35
def verb(x, sec=1.1, dark=4500, mix=.18):
    n = int(SR * sec); ir = filt(R.standard_normal(n) * np.exp(-np.arange(n) / SR * 6 / sec), 'low', dark); ir /= np.sqrt((ir ** 2).sum()); return x + mix * fftconvolve(x, ir)[:len(x)]
class Mix:
    def __init__(s, d): s.x = np.zeros(int(SR * d))
    def add(s, t, y, g=1):
        i = int(round(t * SR)); 
        if i < 0: y = y[-i:]; i = 0
        y = y[:max(0, len(s.x) - i)]; s.x[i:i + len(y)] += g * y
out = sys.argv[1]
def save(name, x, peak=.9): x = x / np.abs(x).max() * peak; f = int(.02 * SR); x[-f:] *= np.linspace(1, 0, f); sf.write(os.path.join(out, name + '.mp3'), x, SR); print(f'{name:12s} {len(x)/SR:.2f}s rms={np.sqrt((x**2).mean()):.3f}')

CH = {'am': ['A2', 'E2', 'A3', 'C4', 'E4'], 'dm': ['D2', 'A2', 'A3', 'D4', 'F4'], 'e': ['E2', 'B2', 'G#3', 'B3', 'E4'], 'f': ['F2', 'C3', 'A3', 'C4', 'F4']}
B = 60 / 120   # نفس BPM بـ games/wolf/wolf-audio.js
def song(ch, full):
    c = CH[ch]; m = Mix(4 * B + 1)
    for i, n in ((0, c[0]), (1.5, c[1]), (2, c[0]), (3.5, c[1])): m.add(i * B, bass(hz(n), .42), .5)
    for i in range(8):                                 # نقرات متسللة على الأوف-بيت
        if i % 2: [m.add(i * B / 2, pluck(hz(n), .5, .6), .17) for n in c[2:]]
        else: m.add(i * B / 2, marimba(hz(c[2 + (i // 2) % 3]) * 2), .15)
        m.add(i * B / 2, shak(.8 if i % 2 else .4), .5)
    for i, f in ((0, dum), (1, tek), (1.5, tek), (2, dum), (3, tek)): m.add(i * B, f(), .55 if f is dum else .28)   # مقسوم
    if full:
        for i in (1, 3): m.add(i * B, clap(), .45)
        for i, n in ((3, c[4]), (3.5, c[3])): m.add(i * B, reed(hz(n), .24), .07)
    return verb(m.x)
for ch in CH: save('bar_' + ch, song(ch, False), .75); save('bar_' + ch + '2', song(ch, True), .8)

# المشي: طبول بعيدة ووتر مشدود
def loop(name, bars, beat, fn, peak):
    d = bars * 4 * beat; m = Mix(d * 3)
    for k in range(3): fn(m, k * d)
    x = verb(m.x, 1.2); a = int((d - .5) * SR); save(name, x[a:a + int((d + 1) * SR)], peak)
def walk(m, o):
    for b in range(16):
        m.add(o + b * B, bass(hz(['A1', 'A1', 'C2', 'B1'][b % 4]) if b % 8 < 6 else hz('G#1'), .5), .6)
        if b % 2 == 0: m.add(o + b * B, dum(), .7)
        if b % 4 == 3: m.add(o + (b + .5) * B, tek(), .25)
    for i, n in enumerate(['A3', 'E4', 'D#4', 'E4', 'C4', 'B3', 'G#3', 'B3']): m.add(o + i * 2 * B, reed(hz(n), 1.6 * B), .11); m.add(o + (i * 2 + 1) * B, marimba(hz(n) * 2), .12)
    t = T(16 * B); m.add(o, filt(R.standard_normal(len(t)), 'band', [250, 700]) * (.5 + .5 * np.sin(2 * np.pi * t / t[-1] * 2)), .02)
loop('walk_loop', 4, B, walk, .8)
C = 60 / 156
MEL = 'A4 C5 E5 D5 C5 B4 A4 G#4 A4 C5 D5 E5 F5 E5 D5 C5 B4 D5 F5 E5 D5 C5 B4 G#4 A4 E4 A4 C5 B4 G#4 A4 A4'.split()
def chase(m, o):
    for b, ch in enumerate(['am', 'am', 'dm', 'am', 'e', 'e', 'am', 'e']):
        c = CH[ch]; p = o + b * 4 * C
        for i in range(8):
            m.add(p + i * C / 2, bass(hz(c[0 if i % 4 < 3 else 1]), .2), .55); m.add(p + i * C / 2, shak(1), .5)
            if i % 2: [m.add(p + i * C / 2, pluck(hz(n), .22, .8), .16) for n in c[2:]]
        for i in range(4): m.add(p + i * C, dum(), .7)
        for i in (1, 3): m.add(p + i * C, clap(), .5); m.add(p + i * C, tek(), .3)
        for i in (.75, 2.5, 3.5, 3.75): m.add(p + i * C, tek(), .22)
        for i in range(4): n = MEL[b * 4 + i]; m.add(p + i * C, reed(hz(n), C * .8), .13); m.add(p + i * C, marimba(hz(n) * 2), .14); m.add(p + (i + .5) * C, marimba(hz(n)), .1)
loop('chase_loop', 8, C, chase, .88)
def party(m, o):
    for b, ch in enumerate(['f', 'am', 'dm', 'e']):
        c = CH[ch]; p = o + b * 4 * B
        for i in range(8): m.add(p + i * B / 2, bass(hz(c[i % 2]), .28), .5); m.add(p + i * B / 2, shak(1), .5); [m.add(p + (i + .5) * B / 2, pluck(hz(n) * 2, .3, .8), .12) for n in c[2:]]
        for i in range(4): m.add(p + i * B, dum(), .7); m.add(p + i * B, clap(.6 if i % 2 == 0 else 1), .4)
        for i, n in enumerate([c[4], c[3], c[4], c[2]]): m.add(p + i * B, marimba(hz(n) * 2), .22); m.add(p + i * B, reed(hz(n) * 2, B * .7), .08)
loop('party_loop', 4, B, party, .85)

# ---- المؤثرات
def knock(): t = T(.35); return (np.sin(2 * np.pi * 118 * t) * np.exp(-t * 26) + .7 * np.sin(2 * np.pi * 236 * t) * np.exp(-t * 40) + .5 * filt(R.standard_normal(len(t)), 'low', 1500) * np.exp(-t * 90))
save('sfx_knock', verb(knock(), .5, 2500, .3), .95)
t = T(3.6); f = np.interp(t, [0, .5, 1.1, 2.4, 3.6], [270, 470, 540, 520, 300]) * (1 + .012 * np.sin(2 * np.pi * 5 * t) * np.clip(t - .8, 0, 1)); ph = 2 * np.pi * np.cumsum(f) / SR
h = sum(a * np.sin(k * ph) for k, a in ((1, 1), (2, .45), (3, .16), (4, .06))) + .05 * filt(R.standard_normal(len(t)), 'band', [500, 1800]); h *= np.interp(t, [0, .3, 2.4, 3.5, 3.6], [0, 1, .9, 0, 0]); m = Mix(5); m.add(0, h); save('sfx_howl', verb(m.x, 2.2, 2600, .7), .8)
t = T(1.3); f = 160 + 130 * np.sin(2 * np.pi * .7 * t) ** 2 + 25 * np.sin(2 * np.pi * 9 * t); cr = np.sign(np.sin(2 * np.pi * np.cumsum(f) / SR)) * (R.uniform(0, 1, len(t)) > .3); save('sfx_door', verb(filt(cr, 'band', [500, 2400]) * np.sin(np.pi * t / 1.3) ** .6, .6), .4)
t = T(.8); save('sfx_poof', filt(R.standard_normal(len(t)), 'low', 1700) * np.exp(-t * 7) + 1.2 * np.sin(2 * np.pi * (75 * t - 25 * t * t)) * np.exp(-t * 6), .9)
m = Mix(.9)
for k in range(3): t = T(.12); m.add(k * .2, filt(R.standard_normal(len(t)), 'band', [500, 3500]) * np.exp(-t * 45) + np.sin(2 * np.pi * 150 * t) * np.exp(-t * 40))
save('sfx_chomp', m.x, .9)
t = T(.7); save('sfx_whoosh', filt(R.standard_normal(len(t)), 'band', [300, 1600]) * np.sin(np.pi * t / .7) ** 3, .6)
t = T(.55); save('sfx_drop', np.sin(2 * np.pi * np.cumsum(np.interp(t, [0, .55], [900, 160])) / SR) * np.interp(t, [0, .05, .55], [0, 1, 0]), .5)
for nm, f, d in (('beep', 660, .16), ('go', 1320, .55), ('tick', 1900, .045)): t = T(d); save('sfx_' + nm, (np.sin(2 * np.pi * f * t) + .3 * np.sin(4 * np.pi * f * t)) * np.exp(-t * 3 / d) * np.minimum(1, t / .003), .5)
m = Mix(1.6); [m.add(i * .09, marimba(hz(n), 1), .6) for i, n in enumerate(['A4', 'C#5', 'E5', 'A5', 'C#6', 'E6'])]; save('sfx_win', verb(m.x), .7)
m = Mix(1.4); [m.add(i * .24, reed(hz(n), .24 if i < 3 else .6), .5) for i, n in enumerate(['E4', 'D#4', 'D4', 'C#4'])]; save('sfx_lose', verb(m.x), .55)
t = T(.09); save('sfx_step', filt(R.standard_normal(len(t)), 'low', 700) * np.exp(-t * 45), .5)
t = T(6); wind = filt(R.standard_normal(len(t)), 'band', [150, 500]) * (.6 + .4 * np.sin(2 * np.pi * t / 6 * 1)); ck = sum(np.sin(2 * np.pi * (4300 + 200 * j) * t) * (np.sin(2 * np.pi * 27 * t) > .2) * (np.sin(2 * np.pi * (j + 2) / 6 * t * 1) > .3) for j in range(2)); save('night_loop', np.r_[(wind + .03 * ck)[-SR // 2:], wind + .03 * ck, (wind + .03 * ck)[:SR // 2]], .5)
