// node --test games/owl-eye/owl-engine.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const E = createRequire(import.meta.url)('./owl-engine.js');

const R = n => () => (n - 2) / 4 + .01; // عشوائي يطلّع الرقم n
function game(n, o = {}) { const G = E.create({ goal: 20, random: R(3), ...o }); for (let i = 0; i < n; i++) G.join({ id: 'p' + i, name: 'P' + i }); G.start(0); return G; }
const next = G => { const t = G.phaseEnds; G.tick(t); return t; };
/** جولة كاملة باختيارات [رقم لكل لاعب] لين بداية الجولة اللي بعدها أو النهاية */
function round(G, picks) { const t = G.phaseEnds - 5000; picks.forEach((c, i) => c && G.choose('p' + i, c, t + i)); next(G); next(G); const s = { pick: G.pick, caught: G.caught.slice() }; next(G); if (G.phase === 'walk') next(G); return s; }

test('قراءة الرقم: 1 إلى 5 بالعربي والإنجليزي بس', () => {
    assert.deepEqual(['1', ' ٣ ', '۵', '0', '6', '12', '2 2', 'هلا', ''].map(E.parsePick), [1, 3, 5, 0, 0, 0, 0, 0, 0]);
});
test('جدول الإقصاء', () => {
    assert.deepEqual([2, 3, 4, 5].map(E.hitBy), [[2, 3], [2, 3, 4], [3, 4, 5], [4, 5]]);
});
for (const [n, out] of [[2, [2, 3]], [3, [2, 3, 4]], [4, [3, 4, 5]], [5, [4, 5]]]) test('الحارس يختار ' + n, () => {
    const G = game(6, { random: R(n) }), s = round(G, [1, 2, 3, 4, 5, 1]);
    assert.equal(s.pick, n); assert.deepEqual(s.caught, out.map(x => 'p' + (x - 1)));
    for (let i = 0; i < 5; i++) assert.equal(G.player('p' + i).steps, out.includes(i + 1) ? 0 : i + 1);
});
test('الحارس ما يختار 1 ولا يطلع برا 2–5، والأربعة كلها تطلع', () => {
    const seen = new Set(); for (let i = 0; i < 400; i++) { const G = game(2, { random: i % 2 ? Math.random : () => .999999 }); next(G); next(G); seen.add(G.pick); }
    assert.deepEqual([...seen].sort(), [2, 3, 4, 5]);
});
test('أول رقم هو المحسوب، وما ينقبل رقم برا وقت الاختيار', () => {
    const G = game(3); assert.equal(G.choose('p0', 1, 10), true); assert.equal(G.choose('p0', 5, 20), false); assert.equal(G.player('p0').choice, 1);
    assert.equal(G.choose('p1', 6, 20), false); assert.equal(G.choose('xx', 2, 20), false);
    next(G); assert.equal(G.phase, 'warn'); assert.equal(G.choose('p1', 1, 21000), false);
});
test('اللي ما اختار يبقى بمكانه وما يطلع', () => { const G = game(3); round(G, [1, 0, 1]); const p = G.player('p1'); assert.equal(p.out, false); assert.equal(p.steps, 0); });
test('لو الكل اختار ما ننتظر باقي الوقت', () => { const G = game(2); G.choose('p0', 1, 1000); assert.equal(G.phaseEnds, 20000); G.choose('p1', 2, 2000); assert.equal(G.phaseEnds, 3200); });
test('الاختيار يتصفّر كل جولة', () => { const G = game(3); round(G, [1, 1, 5]); assert.equal(G.phase, 'choose'); assert.equal(G.cycle, 2); assert.equal(G.player('p0').choice, 0); assert.equal(G.player('p2').steps, 5); });
test('أول واصل: نفس الجولة يفوز الأبعد، وبعدها الأسرع اختياراً', () => {
    let G = game(3, { goal: 4, random: R(2) }); round(G, [4, 5, 1]); assert.equal(G.phase, 'over'); assert.deepEqual(G.winners, ['p1']);
    G = game(3, { goal: 4, random: R(2) }); round(G, [4, 4, 1]); assert.deepEqual(G.winners, ['p0']);
});
test('كل الواصلين: نكمل لين يخلصون', () => {
    const G = game(3, { goal: 4, winMode: 'all', random: R(2) }); round(G, [5, 4, 2]); assert.equal(G.reason, 'home'); assert.deepEqual(G.winners, ['p0', 'p1']);
    const H = game(2, { goal: 4, winMode: 'all', random: R(2) }); round(H, [5, 1]); assert.equal(H.phase, 'choose'); round(H, [0, 5]); assert.deepEqual(H.winners, ['p0', 'p1']);
});
test('آخر لاعب باقي يفوز، ولو طلع الكل يفوز الحارس', () => {
    let G = game(3); round(G, [1, 2, 3]); assert.equal(G.reason, 'last'); assert.deepEqual(G.winners, ['p0']);
    G = game(2); round(G, [2, 3]); assert.equal(G.reason, 'owl'); assert.deepEqual(G.winners, []);
});
test('خلص الوقت: الأقرب يفوز بعد ما تكمل الجولة', () => { const G = game(3, { limitMs: 1000 }); round(G, [1, 5, 1]); assert.equal(G.reason, 'time'); assert.deepEqual(G.winners, ['p1']); });
test('الليزر يقصي لاعب لاعب والمرحلة تكفيهم', () => {
    for (const n of [3, 12, 24]) {
        const G = game(n); for (let i = 0; i < n; i++) G.choose('p' + i, 3, 10 + i); next(G); const t = next(G);
        const at = G.caught.map(id => G.player(id).outAt); assert.equal(at.length, n); assert.ok(at[0] > t);
        at.slice(1).forEach((x, i) => assert.ok(x - at[i] >= 600)); assert.ok(G.phaseEnds - at[n - 1] >= 2000); assert.ok(G.phaseLen < 20000);
        assert.equal(G.gone(G.player('p0'), t), false); assert.equal(G.gone(G.player('p0'), at[0]), true); assert.equal(G.gone(G.player('p1'), at[0]), false);
    }
});
test('إقصاء المذيع', () => { const G = game(3); assert.equal(G.kick('p0'), true); assert.equal(G.phase, 'choose'); G.kick('p1'); assert.deepEqual(G.winners, ['p2']); });
test('البداية تحتاج لاعبين اثنين', () => { const G = E.create(); G.join({ id: 'a' }); assert.equal(G.start(0), false); });
