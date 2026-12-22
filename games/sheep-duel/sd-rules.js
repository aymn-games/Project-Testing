// «نطحة» — قواعد اللعبة (حسابات بس، بدون واجهة ولا مشهد).
// كل لاعب يبدأ بعدد أغنام من الإعدادات. القرعة تختار لاعب ← يكتب كم غنمة يساوم ← يكتب رقم خصمه ← الاثنين يكتبون «نطح»
// ← النطحة الأقوى تفوز وتاخذ الأغنام المساوَم عليها.
// اللي تخلص أغنامه يطلع، واللي ما يكتب بالشات خلال 20 ثانية يطلع (بكل طرق الانتهاء).
export const ANSWER_SEC = 20;

const pick = (a, rnd = Math.random) => a[Math.floor(rnd() * a.length)];
export const alive = players => players.filter(p => p.sheep > 0);

/** أكبر رهان مسموح: ما يتعدّى أغنامه، ولا أغنام أغنى خصم (عشان يلقى خصم يقدر يغطيه). */
export function maxBet(players, me) {
    const best = Math.max(0, ...alive(players).filter(p => p.id !== me.id).map(p => p.sheep));
    return Math.min(me.sheep, best);
}
/** الخصوم اللي عندهم أغنام تغطي الرهان. */
export function rivals(players, me, bet) { return alive(players).filter(p => p.id !== me.id && p.sheep >= bet); }

/** صاحب الدور عشوائي، وما يتكرر نفس الشخص مرتين ورا بعض (إلا لو بقى اثنين: عشوائي بينهم). */
export function pickTurn(players, lastId, rnd) {
    const A = alive(players), L = A.length > 2 ? A.filter(p => p.id !== lastId) : A;
    return pick(L, rnd);
}
/** اختيار عشوائي (للاعبين التجريبيين). */
export function autoBet(max, rnd = Math.random) { return 1 + Math.floor(rnd() * max); }
export function autoRival(players, me, bet, rnd) { return pick(rivals(players, me, bet), rnd); }

/** قوة النطحة 1..100. تنعاد لو طلعت مساوية لنطحة الخصم، فما فيه تعادل. */
export function rollPower(other, rnd = Math.random) { let v; do { v = 1 + Math.floor(rnd() * 100); } while (v === other); return v; }

/**
 * نتيجة المبارزة. a وb = قوة كل طرف أو null لو ما كتب «نطح».
 * واحد بس كتب ← يفوز. محد كتب ← الأغنام تتناطح لحالها (تصير بس لو ما بقى غيرهم، عشان يطلع فائز).
 */
export function resolve(a, b, rnd) {
    const lazy = a == null && b == null;
    if (lazy) { a = rollPower(null, rnd); b = rollPower(a, rnd); }
    return { a: a || 0, b: b || 0, lazy, winner: (a || 0) > (b || 0) ? 'a' : 'b' };
}
export function transfer(winner, loser, bet) { const n = Math.min(bet, loser.sheep); loser.sheep -= n; winner.sheep += n; return n; }

/**
 * نهاية المباراة: { done, winner } أو { done:false, tie:[المتعادلين] } لو خلص الوقت والصدارة متعادلة.
 * end: 'target' أول من يجمع target · 'time' خلص الوقت (timeUp) وأكبر قطيع يفوز · 'last' آخر لاعب يبقى.
 */
export function finish(players, { end, target, timeUp }) {
    const A = alive(players);
    if (A.length <= 1) return { done: true, winner: A[0] || null };
    const top = Math.max(...A.map(p => p.sheep));
    if (end === 'target' ? top < target : end !== 'time' || !timeUp) return { done: false };
    const T = A.filter(p => p.sheep === top);
    return T.length === 1 ? { done: true, winner: T[0] } : { done: false, tie: T };
}

// ---------- قراءة الشات
export function norm(s) { return String(s).trim().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, '').toLowerCase(); }
/** أول رقم بالتعليق (عربي أو إنجليزي)، أو null. */
export function readNumber(s) {
    const m = String(s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).match(/\d+/);
    return m ? parseInt(m[0], 10) : null;
}
/** «نطح» بأي شكل: نطحححح، انطح، نطحه… */
export function isButt(s) { return norm(s).replace(/(.)\1+/g, '$1').includes('نطح'); }
/** «3 أغنام» بصيغة صحيحة. */
export function sheepTxt(n) { return n === 1 ? 'غنمة واحدة' : n === 2 ? 'غنمتين' : n >= 3 && n <= 10 ? n + ' أغنام' : n + ' غنمة'; }
