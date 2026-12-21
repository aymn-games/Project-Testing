#!/usr/bin/env python3
"""
«صِدها» — تجهيز صور الرموز من Microsoft Fluent Emoji (نمط 3D، رخصة MIT).

ينزّل صورة 3D لكل رمز من مستودع microsoft/fluentui-emoji، ويوسّط الرسمة داخل دائرة
نصف قطرها 44.5% من الصورة (نفس قاعدة رسومات SVG بـ fit.js) فتتدوّر بأي زاوية بدون
ما تطلع من دائرتها، ويحفظها WebP 256×256 بـ games/akfash/assets/symbols/<key>.webp.

الرموز اللي ما لها إيموجي (برج المملكة، الدلة، قمع المرور) تبقى رسوماتها الأصلية SVG.

التشغيل (يحتاج Pillow):
    python3 tools/akfash-symbols/fluent.py            # ينزّل الناقص بس
    python3 tools/akfash-symbols/fluent.py --force    # يعيد الكل
"""
import io
import os
import sys
import urllib.parse
import urllib.request

from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'games', 'akfash', 'assets', 'symbols')
BASE = 'https://raw.githubusercontent.com/microsoft/fluentui-emoji/main/assets/'
SIZE = 256
R_ART = 0.445   # نصف قطر دائرة الرسمة من عرض الصورة (ak-layout.js: ART_R = 0.9 من المربع)

# key → اسم مجلد الإيموجي بمستودع Fluent (لازم يطابق مفاتيح core/ak-symbols.js)
FLUENT = {
    'apple': 'Red apple', 'banana': 'Banana', 'watermelon': 'Watermelon', 'grapes': 'Grapes',
    'strawberry': 'Strawberry', 'pizza': 'Pizza', 'icecream': 'Soft ice cream', 'carrot': 'Carrot',
    'burger': 'Hamburger', 'donut': 'Doughnut', 'lion': 'Lion', 'cat': 'Cat face', 'fish': 'Tropical fish',
    'turtle': 'Turtle', 'butterfly': 'Butterfly', 'penguin': 'Penguin', 'bee': 'Honeybee', 'octopus': 'Octopus',
    'camel': 'Camel', 'palm': 'Palm tree', 'tent': 'Tent', 'cactus': 'Cactus', 'rose': 'Rose',
    'mushroom': 'Mushroom', 'car': 'Automobile', 'bicycle': 'Bicycle', 'airplane': 'Airplane', 'boat': 'Sailboat',
    'phone': 'Mobile phone', 'laptop': 'Laptop', 'headphones': 'Headphone', 'camera': 'Camera',
    'bulb': 'Light bulb', 'hammer': 'Hammer', 'scissors': 'Scissors', 'key': 'Key', 'magnet': 'Magnet',
    'umbrella': 'Umbrella', 'glasses': 'Glasses', 'clock': 'Alarm clock', 'rocket': 'Rocket',
    'planet': 'Ringed planet', 'satellite': 'Satellite', 'sun': 'Sun', 'football': 'Soccer ball',
    'basketball': 'Basketball', 'trophy': 'Trophy', 'heart': 'Red heart', 'star': 'Star',
    'lightning': 'High voltage', 'diamond': 'Gem stone', 'trafficlight': 'Vertical traffic light',
    'warning': 'Warning', 'noentry': 'No entry',
    # رموز إضافية (المباراة تختار 57 من كل الرموز)
    'lemon': 'Lemon', 'pineapple': 'Pineapple', 'cherries': 'Cherries', 'popcorn': 'Popcorn',
    'cake': 'Birthday cake', 'egg': 'Egg', 'elephant': 'Elephant', 'giraffe': 'Giraffe',
    'monkey': 'Monkey face', 'rabbit': 'Rabbit face', 'dolphin': 'Dolphin', 'horse': 'Horse face',
    'owl': 'Owl', 'dinosaur': 'T-rex', 'crown': 'Crown', 'gift': 'Wrapped gift', 'balloon': 'Balloon',
    'bell': 'Bell', 'lock': 'Locked', 'guitar': 'Guitar', 'drum': 'Drum', 'book': 'Closed book',
    'pencil': 'Pencil', 'train': 'Locomotive', 'helicopter': 'Helicopter', 'bus': 'Bus',
    'rainbow': 'Rainbow', 'cloud': 'Cloud', 'snowman': 'Snowman', 'fire': 'Fire', 'tree': 'Deciduous tree',
    'tennis': 'Tennis',
}


def file_name(folder):
    return folder.lower().replace(' ', '_') + '_3d.png'


def fetch(folder):
    url = BASE + urllib.parse.quote(folder) + '/3D/' + urllib.parse.quote(file_name(folder))
    with urllib.request.urlopen(url, timeout=30) as r:
        return Image.open(io.BytesIO(r.read())).convert('RGBA')


def fit(img):
    """يوسّط الرسمة ويصغّرها لين أبعد بكسل ظاهر يكون داخل دائرة R_ART"""
    a = img.getchannel('A')
    box = a.getbbox()
    img = img.crop(box)
    w, h = img.size
    a = img.getchannel('A').load()
    cx, cy = w / 2, h / 2
    far = 1.0
    for y in range(0, h, 2):
        for x in range(0, w, 2):
            if a[x, y] > 24:
                d = ((x + .5 - cx) ** 2 + (y + .5 - cy) ** 2) ** .5
                if d > far:
                    far = d
    scale = (R_ART * SIZE) / far
    img = img.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.LANCZOS)
    out = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
    out.paste(img, ((SIZE - img.width) // 2, (SIZE - img.height) // 2), img)
    return out


def main():
    force = '--force' in sys.argv
    os.makedirs(OUT, exist_ok=True)
    bad = []
    for key, folder in FLUENT.items():
        dest = os.path.join(OUT, key + '.webp')
        if os.path.exists(dest) and not force:
            continue
        try:
            fit(fetch(folder)).save(dest, 'WEBP', quality=88, method=6)
            print('ok  ', key)
        except Exception as e:  # noqa: BLE001
            bad.append(key)
            print('FAIL', key, folder, e)
    if bad:
        sys.exit('failed: ' + ', '.join(bad))


if __name__ == '__main__':
    main()
