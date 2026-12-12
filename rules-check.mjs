// node rules-check.mjs — a few table rows per rule in public/rules.js. Exits non-zero on the first failure.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const R = createRequire(import.meta.url)('./public/rules.js');
const at = (s) => new Date(s); // local time

// R-01: day turns over at 04:00
assert.equal(R.dayOf(at('2026-12-13T03:59')), '2026-12-12');
assert.equal(R.dayOf(at('2026-12-13T04:00')), '2026-12-13');

// R-02/R-03: eating window and fast
const meals = [{ t: at('2026-12-12T12:00').toISOString() }, { t: at('2026-12-12T19:00').toISOString() }];
assert.equal(R.fastState(meals, at('2026-12-12T15:00')).mode, 'eat');
assert.equal(+R.fastState(meals, at('2026-12-12T15:00')).until, +at('2026-12-12T20:00'));
const f = R.fastState(meals, at('2026-12-13T09:00'));
assert.equal(f.mode, 'fast'); assert.equal(+f.canEatAt, +at('2026-12-13T11:00'));
assert.equal(R.fastState([], at('2026-12-12T10:00')).mode, 'none');
assert.equal(R.fastState([], at('2026-12-12T10:00'), { kind: 'start', t: at('2026-12-12T08:00').toISOString() }).mode, 'fast');
assert.equal(R.fastState(meals, at('2026-12-12T21:00'), { kind: 'end', t: at('2026-12-12T20:30').toISOString() }).mode, 'eat');

// R-10: end date at 1%/week, ceil
assert.deepEqual(R.planEnd('2026-12-12', 72, 64), { end: '2027-03-06', weeks: 12 }); // 8 / 0.72 = 11.1 → 12
assert.deepEqual(R.planEnd('2026-12-12', 100, 99), { end: '2026-12-19', weeks: 1 });
assert.deepEqual(R.planEnd('2026-12-12', 60, 62), { end: null, weeks: 0 });

// R-11: first targets, floor 1,200
assert.deepEqual(R.targets(72, 64), { kcal: 1300, protein: 102 });
assert.equal(R.targets(55, 50).kcal, 1200); // 875 → floor
assert.equal(R.targets(90.3, 68).kcal, 1760); // 1757.5 → 10s

// R-14: plan line and lead
const set = { start: '2026-12-01', end: '2026-12-11', startKg: 80, goalKg: 60 };
assert.equal(R.planKg(set, '2026-12-06'), 70);
assert.equal(R.lead(set, { '2026-12-06': 69.5 }, '2026-12-06'), 0.5);
assert.equal(R.lead(set, {}, '2026-12-06'), null);
assert.equal(R.planKg({ ...set, end: null }, '2026-12-06'), 60);

// R-32: cost in won
assert.equal(R.costWon({ input_tokens: 1e6, output_tokens: 0 }), 2800);
assert.equal(R.costLabel(R.costWon({ input_tokens: 2000, output_tokens: 500 })), '약 13원'); // (4000+5000)/1e6*1400 = 12.6
assert.equal(R.costLabel(0.4), '1원 미만');

// R-42: lifts save only fully filled rows
assert.deepEqual(R.saveLifts([{ name: 'a', kg: '10', reps: '8', sets: '3' }, { name: 'b', kg: '', reps: '', sets: '' }]), { ok: true, rows: [{ name: 'a', kg: 10, reps: 8, sets: 3 }] });
assert.equal(R.saveLifts([{ name: 'a', kg: '10', reps: '', sets: '3' }]).err, 'partial');
assert.equal(R.saveLifts([{ name: 'a', kg: '', reps: '', sets: '' }]).err, 'empty');
assert.equal(R.saveLifts([{ name: 'a', kg: '-25', reps: '8', sets: '3' }]).rows[0].kg, -25);

// R-61: import validation
const good = { app: 'diet-coach', v: 1, data: { v: 1, set: { start: '2026-12-01', startKg: 72, goalKg: 64, end: '2027-02-23', kcal: 1300, protein: 102, lifts: ['스쿼트'] }, weights: { '2026-12-01': 72 }, meals: [{ id: '1', t: '2026-12-01T03:00:00.000Z', name: '밥', kcal: 300, protein: 6 }], cardio: [], lifts: [], mark: null } };
const ok = R.validateImport(JSON.stringify(good));
assert.equal(ok.meals.length, 1);
assert.equal(R.validateImport('not json'), null);
assert.equal(R.validateImport(JSON.stringify({ ...good, app: 'other' })), null);
assert.equal(R.validateImport(JSON.stringify({ ...good, data: { ...good.data, set: { ...good.data.set, kcal: 900 } } })), null);
const extra = JSON.parse(JSON.stringify(good)); extra.key = 'sk-ant-x'; extra.data.key = 'sk-ant-x'; extra.data.meals[0].evil = '<img>';
const cleaned = R.validateImport(JSON.stringify(extra));
assert.ok(!JSON.stringify(cleaned).includes('sk-ant') && !JSON.stringify(cleaned).includes('evil'));
const badMeal = JSON.parse(JSON.stringify(good)); badMeal.data.meals[0].kcal = '300';
assert.equal(R.validateImport(JSON.stringify(badMeal)), null);

console.log('rules-check: ok');
