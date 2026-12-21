"""
أصوات لعبة «أنا الذيب باكلكم»: يولّد الجمل بأصوات edge-tts ثم يلحّنها على إيقاع الأغنية
(كل كلمة على ضربتها ونغمتها) ويعطي كل شخصية تنسيقها: الذيب غليظ ومبحوح، والأم دافية وواضحة.
كل ملف = جملة طولها مازورة وحدة (4 ضربات)، فأي تسجيل بديل بنفس الاسم والطول يركب مكانه.

  pip install edge-tts truststore numpy scipy soundfile praat-parselmouth
  python tools/wolf-voices.py <مجلد مؤقت> games/wolf/audio [wolf_iam,mom_iam  ← جمل محددة بس]
"""
import asyncio, os, ssl, sys, io, json
import numpy as np, soundfile as sf, parselmouth, truststore
from parselmouth.praat import call
from scipy.signal import butter, sosfilt, fftconvolve
import edge_tts, edge_tts.communicate as _c
for k in ('SSL_CTX', '_SSL_CTX'):
    if hasattr(_c, k): setattr(_c, k, truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT))

BPM = 120; BEAT = 60 / BPM; SR = 44100   # نفس إيقاع اللعبة (wolf-audio.js)
WOLF, MOM = 'ar-SA-HamedNeural', 'ar-KW-NouraNeural'
# أصوات أطفال لجملتي «أنا الذيب باكلكم / وأنا الأم بحميكم» (مثل أطفال يلعبونها): نفس الأصوات بحنجرة أصغر ونغمة أعلى
KID_B, KID_G = 'ar-KW-NouraNeural#kid', 'ar-SA-ZariyahNeural#kid'
TTS_PITCH = {KID_B: '+20Hz', KID_G: '+90Hz'}   # الصوت يطلع من الأساس أعلى، فالتلحين يحرّكه أقل (أنعم وأوضح)
N = {n: i for i, n in enumerate(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])}
def hz(n): return 440 * 2 ** ((N[n[:-1]] + 12 * (int(n[-1]) + 1) - 69) / 12)

# لون: (الاسم بأل، بعد ياء النداء)
COLORS = {'red': 'الأحمر', 'blue': 'الأزرق', 'green': 'الأخضر', 'yellow': 'الأصفر', 'orange': 'البرتقالي',
          'purple': 'البنفسجي', 'pink': 'الوردي', 'sky': 'السماوي', 'brown': 'البنّي', 'white': 'الأبيض'}
# الجملة = [(الكلمة، ضربة البداية، عدد الضربات، النغمات)]
L = {
 'wolf_knock': (WOLF, [('طَقْ', 0, .9, ['A2']), ('طَقْ', 1, .9, ['A2']), ('طَقْ', 2, 1.2, ['C3', 'A2'])]),
 'mom_who':    (MOM,  [('مين', 0, 1, ['A3']), ('عَالباب؟', 1, 2.4, ['C4', 'E4'])]),
 # لحن المناغاة (صول صول | مي لا | صول صول مي)
 'wolf_iam':   (KID_B, [('أنا', 0, .95, ['C4', 'C4']), ('الذِّيب', .95, 1.05, ['A3', 'D4']), ('باكِلْكُم', 2, 1.7, ['C4', 'C4', 'A3'])]),
 'mom_iam':    (KID_G, [('وأنا', 0, .95, ['G4', 'G4']), ('الأُم', .95, 1.05, ['E4', 'A4']), ('بَحْمِيكُم', 2, 1.7, ['G4', 'G4', 'E4'])]),
 'wolf_box':   (WOLF, [('عِندِك', 0, .95, ['D3', 'D3']), ('عُلْبة', .95, 1.05, ['F3', 'E3']), ('ألوان؟', 2, 1.6, ['D3', 'F3'])]),
 'mom_which':  (MOM,  [('أيّ', 0, .8, ['E4']), ('لون', .9, 1, ['G#4']), ('تِختار؟', 2, 1.6, ['B3', 'E4'])]),
 'wolf_hmm':   (WOLF, [('إمممممم', 0, 2.6, ['A2', 'C3', 'A2'])]),
 'wolf_ok':    (WOLF, [('طَيِّب!', 0, 1.6, ['D3', 'A2'])]),
 'mom_window': (MOM,  [('نُطّ', 0, .9, ['E4']), ('مِن', 1, .5, ['E4']), ('الدِّريشة!', 1.5, 2, ['G4', 'E4', 'A3'])]),
 'wolf_laugh': (WOLF, [('ها', 0, .5, ['E3']), ('ها', .5, .5, ['D3']), ('ها', 1, .5, ['C3']), ('ها', 1.5, 1, ['A2'])]),
 'wolf_yum':   (WOLF, [('يَمْ', 0, .7, ['C3']), ('يَمْ', .75, .7, ['C3']), ('لذيذ!', 1.5, 1.6, ['E3', 'A2'])]),
 'mom_bravo':  (MOM,  [('برافو', 0, 1.3, ['E4', 'A4']), ('يا', 1.5, .45, ['G4']), ('بطل!', 2, 1.5, ['E4', 'A4'])]),
}
for k, n in COLORS.items():
    L['wolf_pick_' + k] = (WOLF, [('أختار', 0, .95, ['A2', 'C3']), ('اللون', .95, 1.05, ['D3', 'D3']), (n, 2, 1.75, ['E3', 'E3', 'A2'])])
    L['mom_go_' + k] = (MOM, [('يَلّا', 0, .95, ['E4', 'A4']), ('يا' + n, .95, 1.45, ['A4', 'G4', 'E4']), ('إطلَع!', 2.45, 1.35, ['G4', 'A4'])])

async def fetch(key, voice, words, tmp, sem):
    p = os.path.join(tmp, key)
    text = ' '.join(w[0] for w in words); pitch = TTS_PITCH.get(voice, '+0Hz'); key_text = text + '|' + pitch
    if os.path.exists(p + '.json') and json.load(open(p + '.json', encoding='utf8'))['text'] == key_text: return
    async with sem:
        for a in range(4):
            try:
                b, wb = io.BytesIO(), []
                async for c in edge_tts.Communicate(text, voice.split('#')[0], rate='-8%', pitch=pitch, boundary='WordBoundary', proxy=os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy')).stream():
                    if c['type'] == 'audio': b.write(c['data'])
                    elif c['type'] == 'WordBoundary': wb.append([c['offset'] / 1e7, c['duration'] / 1e7, c['text']])
                open(p + '.mp3', 'wb').write(b.getvalue())
                json.dump({'text': key_text, 'wb': wb}, open(p + '.json', 'w', encoding='utf8'), ensure_ascii=False); return
            except Exception as e:
                if a == 3: raise
                await asyncio.sleep(1.5)

def env(x, sr, w=.012):
    n = int(sr * w); return np.sqrt(np.convolve(x * x, np.ones(n) / n, 'same'))
def bounds(x, sr, wb, k):
    """بدايات الكلمات بالثواني، مضبوطة على أهدأ نقطة قريبة"""
    e = env(x, sr); on = np.where(e > e.max() * .04)[0]; a, z = on[0] / sr, on[-1] / sr
    if len(wb) == k: st = [w[0] for w in wb]; shift = a - st[0]; st = [s + shift for s in st]
    else: st = list(np.linspace(a, z, k + 1)[:-1])
    out = [a]
    for s in st[1:]:
        i0, i1 = int(max(0, s - .07) * sr), int(min(z, s + .07) * sr); out.append((i0 + int(np.argmin(e[i0:i1]))) / sr)
    return out + [z + .03]

def tune(x, sr, words, wb):
    b = bounds(x, sr, wb, len(words)); snd = parselmouth.Sound(x, sr)
    wolf_range = (60, 350) if words[0][3][0][-1] in '23' else (60, 700)
    m = call(snd, 'To Manipulation', .008, *wolf_range)
    pt, dt = call('Create PitchTier', 'p', 0, snd.duration), call('Create DurationTier', 'd', 0, snd.duration)
    fac = []
    for i, (w, st, du, notes) in enumerate(words):
        s0, s1 = b[i], b[i + 1]; f = np.clip(du * BEAT / (s1 - s0), .55, 1.75); fac.append(f)
        call(dt, 'Add point', s0 + .0005, f); call(dt, 'Add point', s1 - .0005, f)
        k = len(notes); step = .008
        # أول نغمة قصيرة شوي والأخيرة أطول، مع انزلاق ناعم بينها واهتزاز بآخر النغمة الطويلة
        ed = np.cumsum([0] + [1] * (k - 1) + [1.35]); ed = ed / ed[-1]
        for t in np.arange(s0, s1, step):
            u = (t - s0) / (s1 - s0); j = min(k - 1, int(np.searchsorted(ed, u, 'right') - 1)); f0 = np.log2(hz(notes[j]))
            if j: g = np.clip((u - ed[j]) * (s1 - s0) * f / .07, 0, 1); f0 = np.log2(hz(notes[j - 1])) * (1 - g) + f0 * g
            else: f0 -= .12 * max(0, 1 - u * (s1 - s0) * f / .06)
            tl = (u - ed[j]) * (s1 - s0) * f
            f0 += np.clip((tl - .16) / .2, 0, 1) * .025 * np.sin(2 * np.pi * 5.6 * tl)
            call(pt, 'Add point', t, 2 ** f0)
    call([pt, m], 'Replace pitch tier'); call([dt, m], 'Replace duration tier')
    y = call(m, 'Get resynthesis (overlap-add)').values[0]
    out = np.zeros(int(sr * (4 * BEAT + .1)))
    pos = b[0] * 1.0; # قبل أول كلمة: المعامل ثابت = معامل الأولى
    cur = b[0] * fac[0]
    for i, (w, st, du, _) in enumerate(words):
        d = (b[i + 1] - b[i]) * fac[i]; seg = y[int(cur * sr):int((cur + d) * sr)].copy(); cur += d
        n = min(len(seg) // 3, int(.012 * sr)); r = np.linspace(0, 1, n); seg[:n] *= r; seg[-n:] *= r[::-1]
        p = int(st * BEAT * sr); seg = seg[:len(out) - p]; out[p:p + len(seg)] += seg
    return out

def tune_legato(x, sr, words, wb):
    """نفس التلحين بس متصل (لصوت الأطفال): الجملة كلها قطعة وحدة بدون قص ولصق كل كلمة،
    المدة تتمدد بنعومة بين الكلمات، والنغمات تنزلق على بعض (مو قفزات)"""
    b = bounds(x, sr, wb, len(words)); snd = parselmouth.Sound(x, sr); k = len(words)
    m = call(snd, 'To Manipulation', .008, 60, 700)
    pt, dt = call('Create PitchTier', 'p', 0, snd.duration), call('Create DurationTier', 'd', 0, snd.duration)
    slot = [(words[i + 1][1] - words[i][1]) if i < k - 1 else words[i][2] for i in range(k)]
    fac = [float(np.clip(slot[i] * BEAT / (b[i + 1] - b[i]), .45, 2.6)) for i in range(k)]
    # السكتات بين الكلمات تنضغط (هي اللي تطلع «تقطيع» لما تتمدد)، والوقت يروح للحروف المسموعة
    e = env(x, sr, .015); hop = .01; SIL = .3
    call(dt, 'Add point', 0, SIL)
    for i in range(k):
        ts = np.arange(b[i], b[i + 1], hop); quiet = np.array([e[min(len(e) - 1, int(t * sr))] < e.max() * .07 for t in ts])
        lv = max(hop, (~quiet).sum() * hop); fv = float(np.clip((slot[i] * BEAT - quiet.sum() * hop * SIL) / lv, .5, 2.4))
        for t, q in zip(ts, quiet): call(dt, 'Add point', t, SIL if q else fv)
    call(dt, 'Add point', snd.duration, SIL)
    G = .12                                                                    # زمن الانزلاق بين النغمتين (ثانية)
    for i, (w, st, du, notes) in enumerate(words):
        s0, s1 = b[i], b[i + 1]; n = len(notes); L = (s1 - s0)
        for t in np.arange(s0, s1, .008):
            u = (t - s0) / L * n; j = min(n - 1, int(u)); f0 = np.log2(hz(notes[j]))
            prev = np.log2(hz(notes[j - 1])) if j else (np.log2(hz(words[i - 1][3][-1])) if i else f0)
            g = np.clip((u - j) * L / n / (G / fac[i]), 0, 1); g = g * g * (3 - 2 * g)   # انزلاق ناعم
            f0 = prev * (1 - g) + f0 * g
            if i == k - 1 and j == n - 1: tl = (u - j) * L / n * fac[i]; f0 += np.clip((tl - .18) / .2, 0, 1) * .018 * np.sin(2 * np.pi * 5.4 * tl)
            call(pt, 'Add point', t, 2 ** f0)
    call([pt, m], 'Replace pitch tier'); call([dt, m], 'Replace duration tier')
    y = call(m, 'Get resynthesis (overlap-add)').values[0]
    y = y[int(b[0] * SIL * sr):]                                               # أول كلمة على أول ضربة (اللي قبلها سكوت مضغوط)
    out = np.zeros(int(sr * (4 * BEAT + .1))); y = y[:len(out)]; out[:len(y)] = y
    n = int(.02 * sr); out[:n] *= np.linspace(0, 1, n); return out

def filt(x, kind, f, sr): return sosfilt(butter(2, f, kind, fs=sr, output='sos'), x)
def verb(x, sr, sec, dark, mix, seed=1):
    r = np.random.default_rng(seed); n = int(sr * sec); ir = r.standard_normal(n) * np.exp(-np.arange(n) / sr * 6.5 / sec); ir = filt(ir, 'low', dark, sr); ir /= np.sqrt((ir ** 2).sum())
    return np.concatenate([x, np.zeros(n)]) + mix * np.concatenate([fftconvolve(x, ir), [0]])[:len(x) + n]
def comp(x, sr, p=.6):
    e = env(x, sr, .03) + 1e-4; return x * (e / e.max()) ** (p - 1) * (e > e.max() * .012)

def wolf(x, sr):
    s = parselmouth.Sound(x, sr)
    y = call(s, 'Change gender', 60, 350, .80, 0, 1, 1).values[0]                         # حنجرة أكبر
    t = np.arange(len(y)) / sr; rng = np.random.default_rng(3)
    rough = np.interp(t, np.arange(0, t[-1] + .05, .02), rng.uniform(.75, 1, len(np.arange(0, t[-1] + .05, .02))))
    y = comp(y, sr); y /= np.abs(y).max() + 1e-9
    growl = np.tanh(y * 4) * (.5 + .5 * np.sign(np.sin(2 * np.pi * 41 * t))) * rough      # بحّة
    y = y + .30 * filt(filt(growl, 'low', 1800, sr), 'high', 90, sr)
    y = y + .45 * filt(y, 'low', 210, sr) + .35 * filt(y, 'high', 2600, sr)
    return verb(np.tanh(y * 1.2), sr, .9, 1900, .20)
def mom(x, sr):
    y = comp(x, sr); y /= np.abs(y).max() + 1e-9; y = filt(y, 'high', 130, sr); y = y + .4 * filt(y, 'high', 3200, sr)
    t = np.arange(len(y)); d = (.017 + .0022 * np.sin(2 * np.pi * .8 * t / sr)) * sr       # كورس خفيف = صوت غنائي
    y = y + .22 * np.interp(t - d, t, y)
    return verb(np.tanh(y), sr, 1.1, 5200, .16)

def kid(x, sr, ratio):
    """صوت طفل: حنجرة أصغر (الفورمانت أعلى) ووضوح، بدون بحّة ولا كورس"""
    y = call(parselmouth.Sound(x, sr), 'Change gender', 60, 700, ratio, 0, 1, 1).values[0]
    y = comp(y, sr, .7); y /= np.abs(y).max() + 1e-9; y = filt(y, 'high', 170, sr); y = y + .3 * filt(y, 'high', 3500, sr)
    return verb(np.tanh(y * 1.1), sr, .7, 6000, .10)

def main(tmp, out, only=None):
    global L
    if only: L = {k: v for k, v in L.items() if k in only}   # جمل محددة بس: ... wolf_iam,mom_iam
    os.makedirs(tmp, exist_ok=True); os.makedirs(out, exist_ok=True)
    async def go():
        sem = asyncio.Semaphore(6); await asyncio.gather(*[fetch(k, v, w, tmp, sem) for k, (v, w) in L.items()])
    asyncio.run(go())
    for k, (v, w) in L.items():
        x, sr = sf.read(os.path.join(tmp, k + '.mp3')); wb = json.load(open(os.path.join(tmp, k + '.json'), encoding='utf8'))['wb']
        y = (tune_legato if v.endswith('#kid') else tune)(x, sr, w, wb); y = kid(y, sr, 1.12 if v == KID_B else 1.17) if v.endswith('#kid') else (wolf if v == WOLF else mom)(y, sr); y = y / np.abs(y).max() * .92
        p = parselmouth.Sound(y, sr).to_pitch(pitch_floor=60, pitch_ceiling=600).selected_array['frequency']; p = p[p > 0]
        print(f"{k:18s} words={len(wb)}/{len(w)} len={len(y)/sr:.2f} f0med={np.median(p) if len(p) else 0:.0f}")
        sf.write(os.path.join(out, k + '.mp3'), y, sr)
if __name__ == '__main__': main(sys.argv[1], sys.argv[2], sys.argv[3].split(',') if len(sys.argv) > 3 else None)
