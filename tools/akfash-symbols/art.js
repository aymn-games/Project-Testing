/**
 * «صِدها» — رسومات الرموز الـ57 (SVG أصلية مرسومة لهذا المشروع، بدون أصول خارجية).
 *
 * كل رسمة viewBox 0 0 100 100، ومحتواها كله داخل دائرة نصف قطرها 46 حول المركز
 * (50,50)، فلما تتدوّر الأيقونة بأي زاوية داخل الكرت ما ينقص منها شي.
 * الأنماط مخلوطة: مجسّم بتدرّجات (3d)، كرتوني بحدود (cartoon)، مسطّح (flat)،
 * هندسي (geometric)، ولوحات مرور وتحذير (sign).
 *
 * التشغيل: node tools/akfash-symbols/build.js  ← يكتب games/akfash/assets/symbols/<key>.svg
 */
'use strict';

var O = '#2b2234';            // لون الحدود للرسومات الكرتونية
function st(w) { return ' stroke="' + O + '" stroke-width="' + (w || 3) + '" stroke-linejoin="round" stroke-linecap="round"'; }
function rg(id, c1, c2, cx, cy) { return '<radialGradient id="' + id + '" cx="' + (cx || '35%') + '" cy="' + (cy || '30%') + '" r="75%"><stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></radialGradient>'; }
function lg(id, c1, c2, x2, y2) { return '<linearGradient id="' + id + '" x1="0" y1="0" x2="' + (x2 == null ? 0 : x2) + '" y2="' + (y2 == null ? 1 : y2) + '"><stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient>'; }
var HI = function (cx, cy, rx, ry, rot) { return '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="#fff" opacity=".45"' + (rot ? ' transform="rotate(' + rot + ' ' + cx + ' ' + cy + ')"' : '') + '/>'; };

var ART = {
    // ------------------------------------------------------------ أطعمة وفواكه
    apple: { style: '3d', defs: rg('a', '#ff6b5e', '#b3121f'), body:
        '<path d="M50 32C37 22 16 28 17 52C18 74 34 88 44 86C47 85 53 85 56 86C66 88 82 74 83 52C84 28 63 22 50 32Z" fill="url(#a)"/>' +
        '<path d="M50 33C50 24 52 18 57 13" fill="none" stroke="#6b3f1d" stroke-width="4.5" stroke-linecap="round"/>' +
        '<path d="M55 25C60 12 74 11 78 15C72 26 62 28 55 25Z" fill="#43a047"/>' + HI(32, 47, 6, 12, -20) },
    banana: { style: 'cartoon', body:
        '<path d="M24 28C22 60 44 82 79 76C84 75 85 69 80 68C55 70 38 56 34 29C33 23 24 23 24 28Z" fill="#ffd93b"' + st() + '/>' +
        '<path d="M29 32C31 54 45 67 66 71" fill="none" stroke="#e0a800" stroke-width="3" stroke-linecap="round"/>' +
        '<path d="M24 27L25 19L32 19L33 28Z" fill="#6b4a1d"' + st(2.5) + '/>' },
    watermelon: { style: 'flat', body:
        '<path d="M10 38A40 40 0 0 0 90 38Z" fill="#2e9e44"/><path d="M15 38A35 35 0 0 0 85 38Z" fill="#e8f5c8"/>' +
        '<path d="M19 38A31 31 0 0 0 81 38Z" fill="#ef3e4a"/>' +
        '<g fill="#2b2234"><ellipse cx="36" cy="48" rx="2.4" ry="3.6"/><ellipse cx="50" cy="55" rx="2.4" ry="3.6"/><ellipse cx="64" cy="48" rx="2.4" ry="3.6"/><ellipse cx="43" cy="62" rx="2.4" ry="3.6"/><ellipse cx="57" cy="62" rx="2.4" ry="3.6"/><ellipse cx="50" cy="44" rx="2.4" ry="3.6"/></g>' },
    grapes: { style: '3d', defs: rg('g', '#b07be6', '#4a1a7a'), body:
        '<path d="M50 24C50 18 53 13 58 10" fill="none" stroke="#6b3f1d" stroke-width="4" stroke-linecap="round"/>' +
        '<path d="M52 20C62 12 76 15 78 20C68 27 58 27 52 20Z" fill="#5cb85c"/>' +
        [[38, 33], [52, 31], [66, 33], [31, 47], [45, 46], [59, 46], [72, 47], [38, 60], [52, 60], [66, 60], [45, 73], [59, 73], [52, 85]].map(function (p) {
            return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="8.2" fill="url(#g)"/><circle cx="' + (p[0] - 3) + '" cy="' + (p[1] - 3) + '" r="2.2" fill="#fff" opacity=".55"/>';
        }).join('') },
    strawberry: { style: 'cartoon', body:
        '<path d="M50 88C30 76 18 58 20 42C22 30 34 26 50 30C66 26 78 30 80 42C82 58 70 76 50 88Z" fill="#e53945"' + st() + '/>' +
        '<g fill="#ffe08a">' + [[35, 44], [50, 42], [65, 44], [30, 56], [43, 55], [57, 55], [70, 56], [38, 67], [50, 68], [62, 67], [46, 78], [54, 78]].map(function (p) { return '<ellipse cx="' + p[0] + '" cy="' + p[1] + '" rx="1.6" ry="2.4"/>'; }).join('') + '</g>' +
        '<path d="M30 30L40 24L44 14L50 22L56 14L60 24L70 30L58 32L50 38L42 32Z" fill="#3fae49"' + st(2.5) + '/>' },
    pizza: { style: 'cartoon', body:
        '<path d="M50 88L16 22C38 12 62 12 84 22Z" fill="#ffc94a"' + st() + '/>' +
        '<path d="M16 22C38 12 62 12 84 22L80 30C60 21 40 21 20 30Z" fill="#d98a3a"' + st(2.5) + '/>' +
        '<g fill="#d7263d"' + st(2) + '><circle cx="40" cy="38" r="6"/><circle cx="60" cy="40" r="6"/><circle cx="50" cy="58" r="5.5"/></g>' +
        '<path d="M33 50C36 54 34 58 37 62M63 55C66 58 63 62 65 66" fill="none" stroke="#f3a712" stroke-width="2.5" stroke-linecap="round"/>' },
    icecream: { style: 'cartoon', body:
        '<path d="M32 48L50 92L68 48Z" fill="#e0a45e"' + st() + '/>' +
        '<path d="M38 56L60 56M41 66L57 66M45 76L54 76M40 50L56 84M60 50L46 84" stroke="#a86a2a" stroke-width="2"/>' +
        '<path d="M26 50C20 40 28 28 38 30C40 18 60 18 62 30C72 28 80 40 74 50Z" fill="#ff8fb8"' + st() + '/>' +
        '<circle cx="50" cy="17" r="6" fill="#d7263d"' + st(2.5) + '/><path d="M50 11C51 7 54 5 57 5" fill="none"' + st(2) + '/>' },
    carrot: { style: 'flat', defs: lg('c', '#ffa53a', '#e8590c', 1, 1), body:
        '<path d="M22 84C20 82 20 79 22 77L60 30C66 24 76 28 76 36C76 40 74 42 72 44Z" fill="url(#c)"/>' +
        '<path d="M40 60L46 64M50 48L56 52M32 71L37 74" stroke="#b54708" stroke-width="2.6" stroke-linecap="round"/>' +
        '<path d="M68 32C66 20 70 12 78 10C78 18 76 26 70 32Z" fill="#2f9e44"/><path d="M70 34C78 26 86 26 90 30C84 36 76 38 70 34Z" fill="#37b24d"/><path d="M69 33C76 22 84 18 88 18C86 26 78 32 69 33Z" fill="#2b8a3e"/>' },
    burger: { style: 'cartoon', body:
        '<path d="M18 46C18 26 34 16 50 16C66 16 82 26 82 46Z" fill="#e9a23b"' + st() + '/>' +
        '<g fill="#fff5d6"><ellipse cx="38" cy="28" rx="2" ry="1.2"/><ellipse cx="52" cy="24" rx="2" ry="1.2"/><ellipse cx="64" cy="32" rx="2" ry="1.2"/><ellipse cx="46" cy="36" rx="2" ry="1.2"/></g>' +
        '<path d="M14 50C20 44 26 54 32 48C38 44 44 54 50 48C56 44 62 54 68 48C74 44 80 54 86 50L84 56L16 56Z" fill="#5fbf3f"' + st(2.5) + '/>' +
        '<path d="M16 56L84 56L76 64L66 58L24 58Z" fill="#ffcf33"' + st(2.5) + '/>' +
        '<rect x="16" y="58" width="68" height="11" rx="5.5" fill="#7a3e1d"' + st(2.5) + '/>' +
        '<path d="M18 72L82 72C82 80 76 84 70 84L30 84C24 84 18 80 18 72Z" fill="#e9a23b"' + st() + '/>' },
    donut: { style: '3d', defs: rg('d', '#ff9ad5', '#d6338a'), body:
        '<circle cx="50" cy="52" r="36" fill="#c98a4b"/>' +
        '<path d="M50 18C72 18 86 32 85 50C84 58 78 56 74 62C70 68 64 62 58 68C52 74 46 66 40 70C34 74 28 66 22 66C14 66 14 56 15 50C16 32 30 18 50 18Z" fill="url(#d)"/>' +
        '<circle cx="50" cy="50" r="11" fill="#fff"/><circle cx="50" cy="50" r="11" fill="none" stroke="#a8652b" stroke-width="3"/>' +
        '<g stroke-width="3.4" stroke-linecap="round"><path d="M32 34l5 -3" stroke="#ffe066"/><path d="M62 28l4 4" stroke="#4dabf7"/><path d="M72 44l-2 5" stroke="#69db7c"/><path d="M28 50l2 5" stroke="#4dabf7"/><path d="M44 30l5 1" stroke="#69db7c"/><path d="M66 58l5 -1" stroke="#ffe066"/><path d="M38 62l-4 3" stroke="#fff"/></g>' },

    // ------------------------------------------------------------ حيوانات
    lion: { style: 'cartoon', body:
        '<path d="M50 8L58 18L70 12L72 25L85 25L80 37L91 46L80 54L86 66L73 67L71 80L59 75L50 86L41 75L29 80L27 67L14 66L20 54L9 46L20 37L15 25L28 25L30 12L42 18Z" fill="#d9480f"' + st() + '/>' +
        '<circle cx="50" cy="48" r="24" fill="#ffc048"' + st() + '/>' +
        '<circle cx="41" cy="43" r="3.4" fill="' + O + '"/><circle cx="59" cy="43" r="3.4" fill="' + O + '"/>' +
        '<ellipse cx="50" cy="58" rx="10" ry="7" fill="#fff1d6"/><path d="M45 53L55 53L50 58Z" fill="' + O + '"/>' +
        '<path d="M50 58L50 62M44 64C47 66 53 66 56 64" fill="none"' + st(2.4) + '/>' },
    cat: { style: 'cartoon', body:
        '<path d="M22 40L20 12L42 28C47 27 53 27 58 28L80 12L78 40C84 48 84 62 78 70C70 82 30 82 22 70C16 62 16 48 22 40Z" fill="#a5adba"' + st() + '/>' +
        '<path d="M26 22L28 36L36 30Z M74 22L72 36L64 30Z" fill="#ffb3c7"/>' +
        '<ellipse cx="38" cy="50" rx="5" ry="7" fill="#9be15d"' + st(2) + '/><ellipse cx="62" cy="50" rx="5" ry="7" fill="#9be15d"' + st(2) + '/>' +
        '<rect x="37" y="45" width="2" height="10" rx="1" fill="' + O + '"/><rect x="61" y="45" width="2" height="10" rx="1" fill="' + O + '"/>' +
        '<path d="M46 60L54 60L50 65Z" fill="#ff7aa2"/><path d="M50 65C50 70 44 72 42 68M50 65C50 70 56 72 58 68" fill="none"' + st(2) + '/>' +
        '<path d="M14 58L32 62M14 68L32 66M86 58L68 62M86 68L68 66" stroke="' + O + '" stroke-width="1.8" stroke-linecap="round"/>' },
    fish: { style: '3d', defs: lg('f', '#4dc3ff', '#0b6fc2'), body:
        '<path d="M70 50L90 32L86 50L90 68Z" fill="#ff922b"/>' +
        '<path d="M12 50C22 30 44 24 62 32C68 35 72 42 74 50C72 58 68 65 62 68C44 76 22 70 12 50Z" fill="url(#f)"/>' +
        '<path d="M38 30L48 18L56 30Z M40 70L48 80L54 70Z" fill="#ff922b"/>' +
        '<path d="M44 38C50 46 50 54 44 62" fill="none" stroke="#08467d" stroke-width="2.6" stroke-linecap="round"/>' +
        '<circle cx="26" cy="46" r="5" fill="#fff"/><circle cx="25" cy="46" r="2.6" fill="' + O + '"/>' + HI(52, 40, 9, 4, -10) },
    turtle: { style: 'cartoon', body:
        '<ellipse cx="22" cy="72" rx="8" ry="6" fill="#8bc34a"' + st(2.5) + '/><ellipse cx="74" cy="72" rx="8" ry="6" fill="#8bc34a"' + st(2.5) + '/>' +
        '<path d="M84 52C92 50 94 42 88 38C84 36 80 40 80 46Z" fill="#8bc34a"' + st(2.5) + '/><circle cx="88" cy="42" r="1.6" fill="' + O + '"/>' +
        '<path d="M10 58C12 52 14 50 16 56Z" fill="#8bc34a"' + st(2) + '/>' +
        '<path d="M12 62C12 36 30 24 48 24C68 24 84 38 84 62Z" fill="#2f9e44"' + st() + '/>' +
        '<path d="M36 62L40 44L56 44L60 62M30 44L40 44M56 44L68 44M48 26L48 44M24 54L36 54M60 54L76 54" fill="none" stroke="#1b5e20" stroke-width="2.6" stroke-linejoin="round"/>' +
        '<rect x="10" y="60" width="76" height="7" rx="3.5" fill="#c5e1a5"' + st(2.5) + '/>' },
    butterfly: { style: 'flat', defs: lg('b1', '#c77dff', '#7b2cbf') + lg('b2', '#4cc9f0', '#4361ee'), body:
        '<path d="M48 46C40 26 24 14 14 20C6 26 12 44 24 50C14 54 12 70 22 76C32 82 44 68 48 54Z" fill="url(#b1)"/>' +
        '<path d="M52 46C60 26 76 14 86 20C94 26 88 44 76 50C86 54 88 70 78 76C68 82 56 68 52 54Z" fill="url(#b2)"/>' +
        '<g fill="#fff" opacity=".8"><circle cx="24" cy="32" r="4"/><circle cx="76" cy="32" r="4"/><circle cx="26" cy="64" r="3"/><circle cx="74" cy="64" r="3"/></g>' +
        '<rect x="46.5" y="30" width="7" height="44" rx="3.5" fill="' + O + '"/><path d="M48 32C44 22 40 18 36 16M52 32C56 22 60 18 64 16" fill="none" stroke="' + O + '" stroke-width="2.2" stroke-linecap="round"/>' },
    penguin: { style: 'cartoon', body:
        '<path d="M50 10C32 10 24 30 24 50C24 72 32 86 50 86C68 86 76 72 76 50C76 30 68 10 50 10Z" fill="#263238"' + st() + '/>' +
        '<path d="M50 30C38 30 34 46 34 58C34 74 40 82 50 82C60 82 66 74 66 58C66 46 62 30 50 30Z" fill="#fff"/>' +
        '<circle cx="42" cy="26" r="4" fill="#fff"/><circle cx="58" cy="26" r="4" fill="#fff"/><circle cx="43" cy="27" r="2" fill="' + O + '"/><circle cx="57" cy="27" r="2" fill="' + O + '"/>' +
        '<path d="M44 34L56 34L50 42Z" fill="#ff9f1c"' + st(2) + '/>' +
        '<path d="M24 46C16 54 14 64 18 68C22 64 26 58 26 52Z M76 46C84 54 86 64 82 68C78 64 74 58 74 52Z" fill="#263238"' + st(2.5) + '/>' +
        '<path d="M36 86C36 82 44 82 46 86Z M54 86C56 82 64 82 64 86Z" fill="#ff9f1c"' + st(2.5) + '/>' },
    bee: { style: 'cartoon', body:
        '<ellipse cx="40" cy="28" rx="13" ry="17" fill="#e3f6ff" opacity=".9"' + st(2.5) + ' transform="rotate(-25 40 28)"/>' +
        '<ellipse cx="60" cy="28" rx="13" ry="17" fill="#e3f6ff" opacity=".9"' + st(2.5) + ' transform="rotate(25 60 28)"/>' +
        '<ellipse cx="50" cy="58" rx="30" ry="24" fill="#ffd43b"' + st() + '/>' +
        '<path d="M38 36C34 46 34 70 38 80M52 34C48 46 48 70 52 82M66 38C62 48 62 68 66 78" fill="none" stroke="' + O + '" stroke-width="6"/>' +
        '<path d="M80 58L90 58" stroke="' + O + '" stroke-width="3" stroke-linecap="round"/>' +
        '<circle cx="28" cy="54" r="3" fill="' + O + '"/><path d="M24 64C27 67 31 67 33 64" fill="none"' + st(2) + '/>' },
    octopus: { style: '3d', defs: rg('o', '#e599f7', '#862e9c'), body:
        '<g fill="none" stroke="#9c36b5" stroke-width="7" stroke-linecap="round"><path d="M30 56C22 66 14 72 12 82"/><path d="M40 60C36 72 32 80 34 88"/><path d="M50 60C50 72 48 80 52 88"/><path d="M60 60C64 72 68 80 66 88"/><path d="M70 56C78 66 86 72 88 82"/></g>' +
        '<path d="M50 12C28 12 20 30 22 46C24 58 34 62 50 62C66 62 76 58 78 46C80 30 72 12 50 12Z" fill="url(#o)"/>' +
        '<circle cx="40" cy="40" r="6" fill="#fff"/><circle cx="60" cy="40" r="6" fill="#fff"/><circle cx="41" cy="41" r="3" fill="' + O + '"/><circle cx="59" cy="41" r="3" fill="' + O + '"/>' +
        '<path d="M44 52C48 55 52 55 56 52" fill="none" stroke="' + O + '" stroke-width="2.4" stroke-linecap="round"/>' + HI(36, 24, 8, 4, -25) },

    // ------------------------------------------------------------ معالم عربية وسعودية
    camel: { style: 'flat', defs: lg('cm', '#d6a461', '#a8722e'), body:
        '<path d="M14 40C14 32 20 28 26 30C30 31 30 36 32 42L34 50C36 40 42 28 52 30C58 31 60 38 62 40C64 34 70 28 76 32C82 36 84 46 84 54L84 82L78 82L77 62L72 62L72 82L66 82L64 62L44 62L42 82L36 82L36 64L31 64L30 82L24 82L26 58C22 52 20 46 20 42C18 42 14 42 14 40Z" fill="url(#cm)"/>' +
        '<circle cx="19" cy="34" r="1.8" fill="' + O + '"/>' +
        '<path d="M14 40L10 42" stroke="#a8722e" stroke-width="3" stroke-linecap="round"/>' +
        '<path d="M84 56C88 60 88 66 86 70" fill="none" stroke="#a8722e" stroke-width="3" stroke-linecap="round"/>' },
    palm: { style: 'cartoon', body:
        '<path d="M46 88L48 44L54 44L56 88Z" fill="#a0672e"' + st() + '/>' +
        '<path d="M47 54L55 54M47 64L55 64M47 74L55 74" stroke="' + O + '" stroke-width="2"/>' +
        '<path d="M51 44C40 30 24 30 12 40C26 36 36 40 51 44Z" fill="#2f9e44"' + st(2.5) + '/>' +
        '<path d="M51 44C62 30 78 30 90 40C76 36 66 40 51 44Z" fill="#37b24d"' + st(2.5) + '/>' +
        '<path d="M51 44C44 28 46 16 54 10C54 22 54 32 51 44Z" fill="#40c057"' + st(2.5) + '/>' +
        '<path d="M51 44C38 42 26 50 22 62C34 54 42 50 51 44Z" fill="#2b8a3e"' + st(2.5) + '/>' +
        '<path d="M51 44C64 42 76 50 80 62C68 54 60 50 51 44Z" fill="#2b8a3e"' + st(2.5) + '/>' +
        '<g fill="#e8590c"' + st(1.8) + '><circle cx="46" cy="48" r="3.4"/><circle cx="52" cy="50" r="3.4"/><circle cx="57" cy="47" r="3.4"/></g>' },
    dallah: { style: '3d', defs: lg('dl', '#ffe08a', '#c48a12', 1, 0), body:
        '<path d="M44 14C44 10 56 10 56 14L58 22L42 22Z" fill="url(#dl)"/><circle cx="50" cy="9" r="3" fill="#c48a12"/>' +
        '<path d="M40 22L60 22C60 30 56 32 56 36C64 44 70 56 70 72L30 72C30 56 36 44 44 36C44 32 40 30 40 22Z" fill="url(#dl)"/>' +
        '<path d="M30 72L70 72L74 84L26 84Z" fill="#b07a10"/>' +
        '<path d="M44 40C34 40 22 34 14 24C12 22 14 20 16 21C24 28 34 32 44 32" fill="none" stroke="#c48a12" stroke-width="5" stroke-linecap="round"/>' +
        '<path d="M66 40C78 38 82 50 78 60C76 64 72 66 68 64" fill="none" stroke="#b07a10" stroke-width="4.5" stroke-linecap="round"/>' +
        '<path d="M36 56L64 56" stroke="#b07a10" stroke-width="2.4"/>' + HI(42, 58, 3, 10, 10) },
    kingdomtower: { style: '3d', defs: lg('kt', '#7fb2ff', '#1c3f8a'), body:
        '<path d="M50 92L34 92L36 70C38 50 38 30 40 6C46 18 48 26 50 30C52 26 54 18 60 6C62 30 62 50 64 70L66 92Z" fill="url(#kt)"/>' +
        '<path d="M50 32C46 32 43 26 41 12C41 26 42 34 50 36C58 34 59 26 59 12C57 26 54 32 50 32Z" fill="#cfe3ff"/>' +
        '<rect x="39" y="34" width="22" height="3.4" rx="1.2" fill="#b0c8f0"/>' +
        '<path d="M50 40L50 90" stroke="#a9c7ff" stroke-width="1.5" opacity=".7"/>' +
        '<path d="M26 92L74 92" stroke="' + O + '" stroke-width="3" stroke-linecap="round"/>' },
    tent: { style: 'cartoon', body:
        '<path d="M8 74L22 36L50 26L78 36L92 74Z" fill="#3b2a22"' + st() + '/>' +
        '<path d="M14 58L86 58" stroke="#d9480f" stroke-width="5"/><path d="M12 64L88 64" stroke="#f1c40f" stroke-width="3"/>' +
        '<path d="M18 52L26 46L34 52L42 46L50 52L58 46L66 52L74 46L82 52" fill="none" stroke="#e03131" stroke-width="2.4"/>' +
        '<path d="M40 74L50 44L60 74Z" fill="#7a5230"' + st(2.5) + '/>' +
        '<path d="M22 36L22 30M50 26L50 18M78 36L78 30" stroke="' + O + '" stroke-width="3" stroke-linecap="round"/>' +
        '<path d="M6 78L94 78" stroke="#d4a373" stroke-width="5" stroke-linecap="round"/>' },

    // ------------------------------------------------------------ نباتات
    cactus: { style: 'cartoon', body:
        '<path d="M42 70L42 20C42 12 58 12 58 20L58 70Z" fill="#40c057"' + st() + '/>' +
        '<path d="M42 50L30 50C24 50 22 46 22 40L22 30C22 26 30 26 30 30L30 42L42 42Z" fill="#40c057"' + st() + '/>' +
        '<path d="M58 44L70 44C74 44 76 40 76 36L76 26C76 22 68 22 68 26L68 36L58 36Z" fill="#40c057"' + st() + '/>' +
        '<path d="M50 18L50 66" stroke="#2b8a3e" stroke-width="2.4"/>' +
        '<path d="M34 70L66 70L62 90L38 90Z" fill="#e8743b"' + st() + '/><rect x="31" y="68" width="38" height="7" rx="2" fill="#f08c4a"' + st(2.5) + '/>' +
        '<circle cx="50" cy="11" r="4" fill="#ff6b9d"' + st(2) + '/>' },
    rose: { style: '3d', defs: rg('r', '#ff5a6e', '#a1081f', '40%', '35%'), body:
        '<path d="M50 50L50 92" stroke="#2f9e44" stroke-width="4.5" stroke-linecap="round"/>' +
        '<path d="M50 74C40 64 26 66 22 72C32 78 42 78 50 74Z" fill="#37b24d"/><path d="M50 66C60 56 74 58 78 64C68 70 58 70 50 66Z" fill="#40c057"/>' +
        '<path d="M50 54C30 54 24 38 28 22C34 26 38 26 42 18C46 24 54 24 58 18C62 26 66 26 72 22C76 38 70 54 50 54Z" fill="url(#r)"/>' +
        '<path d="M38 30C42 40 58 40 62 30C58 34 42 34 38 30Z M44 24C46 30 54 30 56 24" fill="none" stroke="#7a0618" stroke-width="2.4" stroke-linecap="round"/>' },
    mushroom: { style: 'cartoon', body:
        '<path d="M38 56L36 84C36 88 64 88 64 84L62 56Z" fill="#fff4e0"' + st() + '/>' +
        '<path d="M12 56C12 30 30 14 50 14C70 14 88 30 88 56C70 62 30 62 12 56Z" fill="#e03131"' + st() + '/>' +
        '<g fill="#fff"><circle cx="34" cy="34" r="6"/><circle cx="56" cy="26" r="5"/><circle cx="70" cy="44" r="6"/><circle cx="46" cy="46" r="4.5"/><circle cx="24" cy="50" r="3.5"/></g>' },

    // ------------------------------------------------------------ مركبات
    car: { style: '3d', defs: lg('cr', '#ff6b6b', '#c92a2a'), body:
        '<path d="M10 64L10 52C10 48 14 46 18 45L30 42L40 28C42 26 44 25 48 25L66 25C70 25 72 26 74 29L82 42L88 46C90 48 90 50 90 54L90 64Z" fill="url(#cr)"/>' +
        '<path d="M44 30L66 30L72 42L38 42Z" fill="#bde0fe"/><path d="M56 30L56 42" stroke="#c92a2a" stroke-width="2.6"/>' +
        '<circle cx="28" cy="66" r="10" fill="' + O + '"/><circle cx="28" cy="66" r="4.5" fill="#ced4da"/>' +
        '<circle cx="72" cy="66" r="10" fill="' + O + '"/><circle cx="72" cy="66" r="4.5" fill="#ced4da"/>' +
        '<rect x="82" y="48" width="6" height="4" rx="1.5" fill="#ffe066"/><rect x="11" y="50" width="5" height="4" rx="1.5" fill="#ffa8a8"/>' + HI(30, 48, 10, 2.6, 0) },
    bicycle: { style: 'geometric', body:
        '<g fill="none" stroke="' + O + '" stroke-width="4.2"><circle cx="26" cy="62" r="17"/><circle cx="74" cy="62" r="17"/></g>' +
        '<g fill="none" stroke="#1c7ed6" stroke-width="4.2" stroke-linejoin="round" stroke-linecap="round"><path d="M26 62L42 38L66 38L74 62"/><path d="M42 38L52 62L66 38"/><path d="M26 62L52 62"/><path d="M38 30L48 30M42 30L42 38"/><path d="M66 38L64 28L72 26"/></g>' +
        '<circle cx="52" cy="62" r="4" fill="' + O + '"/>' },
    airplane: { style: 'flat', defs: lg('ap', '#ffffff', '#cfd8e3', 1, 0), body:
        '<path d="M50 8C54 8 56 14 56 22L56 40L90 58L90 66L56 56L55 78L66 86L66 92L50 88L34 92L34 86L45 78L44 56L10 66L10 58L44 40L44 22C44 14 46 8 50 8Z" fill="url(#ap)" stroke="#1971c2" stroke-width="2.6" stroke-linejoin="round"/>' +
        '<path d="M46 20L54 20L54 26L46 26Z" fill="#1971c2"/><path d="M70 52L84 60M30 52L16 60" stroke="#e03131" stroke-width="3" stroke-linecap="round"/>' },
    boat: { style: 'cartoon', body:
        '<path d="M50 12L50 62" stroke="' + O + '" stroke-width="3.4"/>' +
        '<path d="M52 14L80 56L52 56Z" fill="#fff"' + st(2.5) + '/><path d="M48 22L24 56L48 56Z" fill="#ff8787"' + st(2.5) + '/>' +
        '<path d="M14 62L86 62L76 78L24 78Z" fill="#8b5a2b"' + st() + '/>' +
        '<path d="M8 84C16 80 24 88 32 84C40 80 48 88 56 84C64 80 72 88 80 84C84 82 88 82 92 84" fill="none" stroke="#339af0" stroke-width="4" stroke-linecap="round"/>' },

    // ------------------------------------------------------------ أدوات إلكترونية
    phone: { style: '3d', defs: lg('ph', '#74c0fc', '#5f3dc4', 1, 1), body:
        '<rect x="28" y="8" width="44" height="84" rx="9" fill="#212529"/>' +
        '<rect x="32" y="15" width="36" height="68" rx="4" fill="url(#ph)"/>' +
        '<rect x="44" y="10.5" width="12" height="2.6" rx="1.3" fill="#495057"/><rect x="43" y="86" width="14" height="2.6" rx="1.3" fill="#adb5bd"/>' +
        '<g fill="#fff" opacity=".85"><rect x="36" y="22" width="8" height="8" rx="2"/><rect x="46" y="22" width="8" height="8" rx="2"/><rect x="56" y="22" width="8" height="8" rx="2"/><rect x="36" y="34" width="8" height="8" rx="2"/><rect x="46" y="34" width="8" height="8" rx="2"/></g>' },
    laptop: { style: 'flat', defs: lg('lp', '#a5d8ff', '#4dabf7'), body:
        '<rect x="20" y="24" width="60" height="40" rx="4" fill="#343a40"/><rect x="24" y="28" width="52" height="32" rx="2" fill="url(#lp)"/>' +
        '<path d="M10 68L90 68L84 78L16 78Z" fill="#adb5bd"/><rect x="42" y="69" width="16" height="3" rx="1.5" fill="#868e96"/>' +
        '<path d="M30 52L40 42L48 48L58 36L70 50" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' },
    headphones: { style: '3d', defs: lg('hp', '#ff8787', '#c2255c'), body:
        '<path d="M20 60L20 50C20 30 34 16 50 16C66 16 80 30 80 50L80 60" fill="none" stroke="#343a40" stroke-width="7" stroke-linecap="round"/>' +
        '<rect x="12" y="52" width="20" height="32" rx="9" fill="url(#hp)"/><rect x="68" y="52" width="20" height="32" rx="9" fill="url(#hp)"/>' +
        '<rect x="28" y="56" width="7" height="24" rx="3" fill="#343a40"/><rect x="65" y="56" width="7" height="24" rx="3" fill="#343a40"/>' + HI(19, 62, 3, 6) + HI(75, 62, 3, 6) },
    camera: { style: '3d', defs: rg('cmr', '#5c7cfa', '#0b1a4a', '40%', '35%'), body:
        '<path d="M14 34C14 30 17 28 20 28L34 28L40 20L60 20L66 28L80 28C83 28 86 30 86 34L86 72C86 76 83 78 80 78L20 78C17 78 14 76 14 72Z" fill="#495057"/>' +
        '<rect x="14" y="36" width="72" height="8" fill="#343a40"/>' +
        '<circle cx="50" cy="54" r="19" fill="#dee2e6"/><circle cx="50" cy="54" r="14" fill="url(#cmr)"/><circle cx="45" cy="49" r="4" fill="#fff" opacity=".7"/>' +
        '<rect x="70" y="31" width="10" height="5" rx="2" fill="#ffd43b"/><circle cx="24" cy="31" r="3" fill="#ff6b6b"/>' },
    bulb: { style: '3d', defs: rg('bl', '#fff9db', '#fcc419', '45%', '40%'), body:
        '<circle cx="50" cy="38" r="34" fill="#fff3bf" opacity=".55"/>' +
        '<path d="M50 12C34 12 24 24 24 38C24 48 30 54 36 60C38 62 38 66 38 70L62 70C62 66 62 62 64 60C70 54 76 48 76 38C76 24 66 12 50 12Z" fill="url(#bl)" stroke="#e8a400" stroke-width="2.4"/>' +
        '<path d="M44 68L44 50L40 44M56 68L56 50L60 44M44 50C46 46 54 46 56 50" fill="none" stroke="#e67700" stroke-width="2" stroke-linecap="round"/>' +
        '<rect x="37" y="70" width="26" height="6" rx="2" fill="#adb5bd"/><rect x="38" y="76" width="24" height="6" rx="2" fill="#868e96"/><path d="M42 82L58 82L54 88L46 88Z" fill="#495057"/>' },

    // ------------------------------------------------------------ أدوات ومعدات
    hammer: { style: 'flat', defs: lg('hm', '#ced4da', '#6c757d'), body:
        '<path d="M44 40L56 40L60 90C60 92 40 92 40 90Z" fill="#c07c3a" transform="rotate(-35 50 50)"/>' +
        '<path d="M24 22L70 22C76 22 80 26 80 32L80 40L24 40L18 34L18 28Z" fill="url(#hm)" transform="rotate(-35 50 50)"/>' +
        '<path d="M44 52L56 52" stroke="#8a5523" stroke-width="3" transform="rotate(-35 50 50)"/>' },
    scissors: { style: 'cartoon', body:
        '<path d="M50 50L22 12C20 10 26 8 28 10L56 44Z" fill="#dee2e6"' + st(2.5) + '/>' +
        '<path d="M50 50L78 12C80 10 74 8 72 10L44 44Z" fill="#ced4da"' + st(2.5) + '/>' +
        '<g fill="none" stroke="#f03e3e" stroke-width="7"><circle cx="34" cy="72" r="12"/><circle cx="66" cy="72" r="12"/></g>' +
        '<path d="M50 50L40 62M50 50L60 62" stroke="#f03e3e" stroke-width="7" stroke-linecap="round"/><circle cx="50" cy="50" r="3.4" fill="' + O + '"/>' },
    key: { style: '3d', defs: lg('ky', '#ffe066', '#e67700', 1, 1), body:
        '<g transform="rotate(-40 50 50)"><circle cx="28" cy="50" r="18" fill="url(#ky)"/><circle cx="24" cy="50" r="7" fill="#fff"/>' +
        '<path d="M44 45L90 45L90 55L84 55L84 64L76 64L76 55L70 55L70 62L62 62L62 55L44 55Z" fill="url(#ky)"/></g>' },
    magnet: { style: 'cartoon', body:
        '<path d="M16 20L38 20L38 54C38 62 44 66 50 66C56 66 62 62 62 54L62 20L84 20L84 54C84 74 68 88 50 88C32 88 16 74 16 54Z" fill="#e03131"' + st() + '/>' +
        '<rect x="16" y="12" width="22" height="16" rx="2" fill="#dee2e6"' + st() + '/><rect x="62" y="12" width="22" height="16" rx="2" fill="#dee2e6"' + st() + '/>'  },
    umbrella: { style: 'flat', body:
        '<path d="M50 50L50 80C50 88 38 88 38 80" fill="none" stroke="#495057" stroke-width="4.5" stroke-linecap="round"/>' +
        '<path d="M10 52C10 30 28 12 50 12C72 12 90 30 90 52C84 46 76 46 70 52C64 46 56 46 50 52C44 46 36 46 30 52C24 46 16 46 10 52Z" fill="#7048e8"/>' +
        '<path d="M50 12C40 22 32 36 30 52C36 46 44 46 50 52C56 46 64 46 70 52C68 36 60 22 50 12Z" fill="#ffd43b"/>' +
        '<path d="M50 12C46 24 46 40 50 52C54 40 54 24 50 12Z" fill="#ff6b6b"/><circle cx="50" cy="10" r="3" fill="#495057"/>' },
    glasses: { style: 'cartoon', body:
        '<path d="M10 40L18 36M90 40L82 36" stroke="' + O + '" stroke-width="4" stroke-linecap="round"/>' +
        '<rect x="14" y="36" width="30" height="26" rx="11" fill="#a5d8ff" fill-opacity=".55" stroke="' + O + '" stroke-width="5"/>' +
        '<rect x="56" y="36" width="30" height="26" rx="11" fill="#a5d8ff" fill-opacity=".55" stroke="' + O + '" stroke-width="5"/>' +
        '<path d="M44 44C47 40 53 40 56 44" fill="none" stroke="' + O + '" stroke-width="4.5" stroke-linecap="round"/>' +
        '<path d="M20 44L28 40M62 44L70 40" stroke="#fff" stroke-width="3" stroke-linecap="round"/>' },
    clock: { style: 'cartoon', body:
        '<path d="M22 26C16 20 20 10 28 12M78 26C84 20 80 10 72 12" fill="#ff922b"' + st() + '/>' +
        '<path d="M30 80L24 88M70 80L76 88" stroke="' + O + '" stroke-width="4" stroke-linecap="round"/>' +
        '<circle cx="50" cy="52" r="32" fill="#ff922b"' + st() + '/><circle cx="50" cy="52" r="25" fill="#fff"' + st(2) + '/>' +
        '<path d="M50 34L50 52L62 58" fill="none" stroke="' + O + '" stroke-width="3.6" stroke-linecap="round"/>' +
        '<g fill="' + O + '"><circle cx="50" cy="31" r="1.8"/><circle cx="71" cy="52" r="1.8"/><circle cx="50" cy="73" r="1.8"/><circle cx="29" cy="52" r="1.8"/></g>' },

    // ------------------------------------------------------------ فضاء
    rocket: { style: 'cartoon', body:
        '<path d="M42 72C40 82 44 90 50 94C56 90 60 82 58 72Z" fill="#ff922b"/><path d="M45 72C44 80 47 85 50 88C53 85 56 80 55 72Z" fill="#ffd43b"/>' +
        '<path d="M36 58L22 72L22 60L34 46Z M64 58L78 72L78 60L66 46Z" fill="#e03131"' + st(2.5) + '/>' +
        '<path d="M50 6C62 16 66 34 64 50L62 72L38 72L36 50C34 34 38 16 50 6Z" fill="#f8f9fa"' + st() + '/>' +
        '<path d="M42 16C46 12 54 12 58 16C55 9 45 9 42 16Z" fill="#e03131"/>' +
        '<circle cx="50" cy="38" r="8" fill="#4dabf7"' + st(2.5) + '/><path d="M46 62L54 62" stroke="#e03131" stroke-width="3"/>' },
    planet: { style: '3d', defs: rg('pl', '#ffd8a8', '#e8590c') + '<clipPath id="pf"><rect x="0" y="52" width="100" height="50"/></clipPath>', body:
        '<g transform="rotate(-18 50 52)"><ellipse cx="50" cy="52" rx="44" ry="13" fill="none" stroke="#9775fa" stroke-width="5"/>' +
        '<circle cx="50" cy="50" r="25" fill="url(#pl)"/>' +
        '<path d="M28 44C40 40 60 40 74 46M27 56C40 54 62 56 73 58" fill="none" stroke="#c2410c" stroke-width="2.6" opacity=".55"/>' +
        '<ellipse cx="50" cy="52" rx="44" ry="13" fill="none" stroke="#b197fc" stroke-width="5" clip-path="url(#pf)"/></g>' },
    satellite: { style: 'flat', defs: lg('sp', '#4dabf7', '#1864ab'), body:
        '<g transform="rotate(-30 50 50)">' +
        '<rect x="8" y="40" width="26" height="20" fill="url(#sp)" stroke="#adb5bd" stroke-width="2"/><path d="M17 40L17 60M25 40L25 60M8 50L34 50" stroke="#a5d8ff" stroke-width="1.4"/>' +
        '<rect x="66" y="40" width="26" height="20" fill="url(#sp)" stroke="#adb5bd" stroke-width="2"/><path d="M75 40L75 60M83 40L83 60M66 50L92 50" stroke="#a5d8ff" stroke-width="1.4"/>' +
        '<path d="M34 50L40 50M60 50L66 50" stroke="#868e96" stroke-width="3"/>' +
        '<rect x="40" y="38" width="20" height="24" rx="3" fill="#ffd43b" stroke="#e67700" stroke-width="2"/>' +
        '<path d="M50 38L50 28" stroke="#868e96" stroke-width="2.6"/><path d="M40 22C44 30 56 30 60 22Z" fill="#dee2e6" stroke="#868e96" stroke-width="2"/></g>' },
    sun: { style: 'geometric', defs: rg('sn', '#fff3bf', '#fab005', '50%', '50%'), body:
        Array.apply(null, Array(12)).map(function (_, i) { return '<path d="M50 4L55 18L45 18Z" fill="#fd7e14" transform="rotate(' + i * 30 + ' 50 50)"/>'; }).join('') +
        '<circle cx="50" cy="50" r="27" fill="url(#sn)"/><circle cx="50" cy="50" r="27" fill="none" stroke="#f08c00" stroke-width="2.4"/>' },

    // ------------------------------------------------------------ رياضة
    football: { style: '3d', defs: rg('fb', '#ffffff', '#ced4da'), body:
        '<circle cx="50" cy="50" r="40" fill="url(#fb)" stroke="' + O + '" stroke-width="2.6"/>' +
        '<path d="M50 36L63 45L58 60L42 60L37 45Z" fill="' + O + '"/>' +
        '<g fill="' + O + '"><path d="M50 10L60 13L58 22L50 26L42 22L40 13Z"/><path d="M86 42L88 54L80 58L72 50L74 40Z"/><path d="M14 42L12 54L20 58L28 50L26 40Z"/><path d="M28 82L22 74L30 70L40 76L38 86Z"/><path d="M72 82L78 74L70 70L60 76L62 86Z"/></g>' +
        '<path d="M50 26L50 36M74 40L63 45M26 40L37 45M40 76L42 60M60 76L58 60" stroke="' + O + '" stroke-width="2"/>' },
    basketball: { style: '3d', defs: rg('bb', '#ffa94d', '#d9480f'), body:
        '<circle cx="50" cy="50" r="40" fill="url(#bb)"/>' +
        '<g fill="none" stroke="#5c2a08" stroke-width="3"><circle cx="50" cy="50" r="40"/><path d="M10 50L90 50M50 10L50 90"/><path d="M22 22C32 34 32 66 22 78M78 22C68 34 68 66 78 78"/></g>' },
    trophy: { style: '3d', defs: lg('tr', '#ffe066', '#f08c00', 1, 0), body:
        '<path d="M30 18L70 18L68 44C66 56 58 62 50 62C42 62 34 56 32 44Z" fill="url(#tr)"/>' +
        '<path d="M30 24C18 22 14 30 16 38C18 46 26 50 33 50M70 24C82 22 86 30 84 38C82 46 74 50 67 50" fill="none" stroke="#f08c00" stroke-width="5" stroke-linecap="round"/>' +
        '<rect x="45" y="60" width="10" height="14" fill="#f08c00"/><rect x="32" y="74" width="36" height="12" rx="2" fill="#7950f2"/><rect x="38" y="78" width="24" height="4" rx="1" fill="#ffd43b"/>' +
        '<path d="M50 28L53 35L60 35L54 40L57 47L50 42L43 47L46 40L40 35L47 35Z" fill="#fff" opacity=".85"/>' },

    // ------------------------------------------------------------ أشكال هندسية
    heart: { style: '3d', defs: rg('ht', '#ff8fa3', '#c9184a'), body:
        '<path d="M50 86C24 66 10 52 10 34C10 20 20 12 32 12C40 12 46 16 50 24C54 16 60 12 68 12C80 12 90 20 90 34C90 52 76 66 50 86Z" fill="url(#ht)"/>' + HI(30, 30, 8, 5, -35) },
    star: { style: 'geometric', defs: lg('sr', '#66d9e8', '#1c7ed6', 1, 1), body:
        '<path d="M50 6L62 36L94 38L69 58L77 90L50 72L23 90L31 58L6 38L38 36Z" fill="url(#sr)" stroke="#1864ab" stroke-width="2.6" stroke-linejoin="round"/>' +
        '<path d="M50 20L57 39L50 56L43 39Z" fill="#fff" opacity=".35"/>' },
    lightning: { style: 'geometric', body:
        '<path d="M60 6L22 54L46 54L36 94L78 40L54 40L66 6Z" fill="#ffd43b" stroke="' + O + '" stroke-width="3" stroke-linejoin="round"/>' +
        '<path d="M58 14L34 48L44 48" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".8"/>' },
    diamond: { style: '3d', body:
        '<path d="M26 18L74 18L92 40L50 88L8 40Z" fill="#66d9e8"/>' +
        '<path d="M8 40L92 40L74 18L26 18Z" fill="#99e9f2"/><path d="M26 18L36 40L50 18L64 40L74 18Z" fill="#c5f6fa"/>' +
        '<path d="M36 40L50 88L64 40Z" fill="#3bc9db"/><path d="M8 40L50 88L36 40Z" fill="#22b8cf"/>' +
        '<path d="M26 18L74 18L92 40L50 88L8 40Z" fill="none" stroke="#0b7285" stroke-width="2.4" stroke-linejoin="round"/>' },

    // ------------------------------------------------------------ مرور وتحذير
    trafficlight: { style: 'sign', body:
        '<rect x="44" y="80" width="12" height="14" fill="#495057"/>' +
        '<rect x="30" y="6" width="40" height="76" rx="10" fill="#212529"/>' +
        '<circle cx="50" cy="22" r="9" fill="#ff3b30"/><circle cx="50" cy="44" r="9" fill="#ffcc00"/><circle cx="50" cy="66" r="9" fill="#34c759"/>' +
        '<circle cx="47" cy="19" r="2.6" fill="#fff" opacity=".6"/>' },
    warning: { style: 'sign', body:
        '<path d="M50 8L94 84L6 84Z" fill="#ffd43b" stroke="#212529" stroke-width="5" stroke-linejoin="round"/>' +
        '<rect x="45" y="34" width="10" height="28" rx="4" fill="#212529"/><circle cx="50" cy="72" r="5.5" fill="#212529"/>' },
    noentry: { style: 'sign', body:
        '<circle cx="50" cy="50" r="42" fill="#e03131"/><circle cx="50" cy="50" r="42" fill="none" stroke="#fff" stroke-width="3"/>' +
        '<rect x="20" y="42" width="60" height="16" rx="3" fill="#fff"/>' },
    cone: { style: 'sign', body:
        '<path d="M42 10L58 10L76 80L24 80Z" fill="#ff6b00"/>' +
        '<path d="M37 30L63 30L67 46L33 46Z" fill="#fff"/><path d="M30 58L70 58L73 70L27 70Z" fill="#fff"/>' +
        '<rect x="12" y="80" width="76" height="10" rx="3" fill="#e8590c"/>' }
};

module.exports = { ART: ART };
