// التشغيل: node games/lucky-number/ln-engine.test.js
const E = require('./ln-engine.js'), A = require('assert');
const L = (t, n) => Array.from({ length: n }, (_, i) => t + (i + 1));

A.deepStrictEqual(E.evaluate([1, 7, 3]), { sevens: 1, kills: 1, bench: 0 });
A.deepStrictEqual(E.evaluate([7, 0, 7]), { sevens: 2, kills: 2, bench: 0 });
A.deepStrictEqual(E.evaluate([7, 7, 7]), { sevens: 3, kills: 5, bench: 0 });
A.deepStrictEqual(E.evaluate([7, 2, 2]), { sevens: 1, kills: 1, bench: 1 });
A.deepStrictEqual(E.evaluate([4, 4, 1]), { sevens: 0, kills: 0, bench: 1 });
A.deepStrictEqual(E.evaluate([4, 1, 4]), { sevens: 0, kills: 0, bench: 0 }); // مو متجاورين
A.deepStrictEqual(E.evaluate([4, 4, 4]), { sevens: 0, kills: 0, bench: 1 });

// 8 أساسيين والباقي احتياط، والبديل ياخذ نفس الخانة
let g = E.create([L('a', 10), L('b', 8)], 8);
A.strictEqual(g.teams[0].seats.length, 8); A.strictEqual(g.teams[0].bench.length, 2);
let r = E.killSeats(g, 0, [2, 5, 6]);
A.deepStrictEqual(r.came, [{ seat: 2, player: 'a9' }, { seat: 5, player: 'a10' }]);
A.strictEqual(g.teams[0].seats[6], null); A.strictEqual(E.remaining(g.teams[0]), 7);
A.strictEqual(E.killBench(g, 0), null);

// الإرجاع: للخانة الفاضية أول، وبعدها آخر الاحتياط
A.deepStrictEqual(g.teams[0].out, ['a3', 'a6', 'a7']);
A.deepStrictEqual(E.revive(g, 0, [0, 2]), [{ seat: 6, player: 'a3' }, { seat: -1, player: 'a7' }]);
A.deepStrictEqual(g.teams[0].out, ['a6']); A.deepStrictEqual(g.teams[0].bench, ['a7']); A.strictEqual(E.remaining(g.teams[0]), 9);
A.deepStrictEqual(E.parseNums('12', 14), [12]); A.deepStrictEqual(E.parseNums('3 11', 14), [3, 11]);

{ const b = E.create([L('a', 5), L('b', 2)], 2); A.strictEqual(E.killBench(b, 0, 1), 'a4'); A.deepStrictEqual(b.teams[0].bench, ['a3', 'a5']); A.ok(E.killBench(b, 0)); }

// تبادل الدور وتخطي الخانات الفاضية
g = E.create([L('a', 3), L('b', 3)], 8); const seen = [];
E.killSeats(g, 1, [0]);
for (let i = 0; i < 6; i++) { seen.push(E.current(g)); E.next(g); }
A.deepStrictEqual(seen, ['a1', 'b2', 'a2', 'b3', 'a3', 'b2']);

// الفوز والوقت
g = E.create([L('a', 2), L('b', 2)], 8);
A.strictEqual(E.winner(g, true), -1); E.killSeats(g, 1, [0]);
A.strictEqual(E.winner(g, false), -1); A.strictEqual(E.winner(g, true), 0);
E.killSeats(g, 1, [1]); A.strictEqual(E.winner(g, false), 0);

// الشات
A.strictEqual(E.parseMachine(' ٢ '), 2); A.strictEqual(E.parseMachine('4'), 0); A.strictEqual(E.parseMachine('12'), 0); A.strictEqual(E.parseMachine('1 يلا'), 0);
A.deepStrictEqual(E.parseNums('١ 4 5', 8), [1, 4, 5]); A.deepStrictEqual(E.parseNums('145', 8), [1, 4, 5]);
A.deepStrictEqual(E.parseNums('9', 8), []); A.deepStrictEqual(E.parseNums('رقم 3', 8), []);

// التوزيع: السبعة بنسبتها، وباقي الأرقام كلها تطلع
const c = Array(10).fill(0); for (let i = 0; i < 60000; i++) E.roll(0.2).forEach(d => c[d]++);
A.ok(Math.abs(c[7] / 180000 - 0.2) < 0.01); c.forEach((n, d) => d !== 7 && A.ok(Math.abs(n / 180000 - 0.8 / 9) < 0.01, 'digit ' + d));

// مباريات كاملة 8 ضد 8: تخلص دايماً وبفايز
const sim = p => { let sum = 0; for (let m = 0; m < 400; m++) { const s = E.create([L('a', 8), L('b', 8)], 8); let w;
    while ((w = E.winner(s, false)) < 0) { const e = E.evaluate(E.roll(p)), k = 1 - s.turn; A.ok(E.current(s)); if (e.bench) E.killBench(s, k); E.killSeats(s, k, E.occupied(s.teams[k]).slice(0, e.kills)); if (E.winner(s, false) < 0) E.next(s); }
    sum += s.turns; } return Math.round(sum / 400); };
console.log('متوسط عدد الأدوار 8 ضد 8:', Object.keys(E.LUCK).map(k => k + '=' + sim(E.LUCK[k])).join(' '));
console.log('ok');
