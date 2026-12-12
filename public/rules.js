// Pure rules for diet-coach. R-xx ids match the planning spec (detail_standalone.md §10).
// Works as a browser global (window.Rules) and as a Node module (rules-check.mjs).
(function (root) {
  const H = 3600000, D = 24 * H;
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseDay = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return ymd(d); };
  const WD = ['일', '월', '화', '수', '목', '금', '토'];

  // R-01: the day turns over at 04:00 local time.
  const dayOf = t => ymd(new Date(+new Date(t) - 4 * H));
  const md = s => { const d = parseDay(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const dayLabel = s => { const d = parseDay(s); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${WD[d.getDay()]}`; };

  // R-02/R-03: meals = [{t}] ; mark = last fast button press {kind:'start'|'end', t}.
  function fastState(meals, now, mark) {
    const ts = meals.map(m => +new Date(m.t)).filter(t => t <= +now).sort((a, b) => a - b);
    const fast = s => ({ mode: 'fast', since: new Date(s), elapsed: now - s, canEatAt: new Date(s + 16 * H), left: Math.max(0, s + 16 * H - now) });
    const m = mark && +new Date(mark.t) <= +now ? { kind: mark.kind, t: +new Date(mark.t) } : null;
    const after = m ? ts.filter(t => t >= m.t) : [];
    if (m?.kind === 'start' && !after.length) return fast(m.t);
    if (m?.kind === 'end') {
      if (+now < m.t + 8 * H) return { mode: 'eat', first: new Date(m.t), until: new Date(m.t + 8 * H), left: m.t + 8 * H - now };
      return fast(after.length ? after[after.length - 1] : m.t + 8 * H);
    }
    if (!ts.length) return { mode: 'none' };
    const today = dayOf(now);
    const first = ts.find(t => dayOf(t) === today);
    if (first !== undefined && +now < first + 8 * H) return { mode: 'eat', first: new Date(first), until: new Date(first + 8 * H), left: first + 8 * H - now };
    return fast(ts[ts.length - 1]);
  }

  // R-10: end date at 1% of start weight per week. Goal >= start → no end date.
  function planEnd(start, startKg, goalKg) {
    const loss = startKg - goalKg;
    if (!(loss > 0)) return { end: null, weeks: 0 };
    const weeks = Math.ceil(loss / (startKg * 0.01) - 1e-9);
    return { end: addDays(start, weeks * 7), weeks };
  }
  // Plan line weight on a day: straight start → end; no end → flat at goal.
  function planKg(set, day) {
    if (!set) return null;
    if (!set.end) return set.goalKg;
    const s = parseDay(set.start), e = parseDay(set.end), d = parseDay(day);
    const f = Math.min(1, Math.max(0, (d - s) / (e - s)));
    return set.startKg + (set.goalKg - set.startKg) * f;
  }
  // R-14: plan(today) − latest weight; > 0 = ahead of plan. null without weights.
  function lead(set, weights, today) {
    const days = Object.keys(weights || {}).filter(d => d <= today).sort();
    if (!set || !days.length) return null;
    return Math.round((planKg(set, today) - weights[days[days.length - 1]]) * 10) / 10;
  }

  // R-11: first targets.
  const KCAL_MIN = 1200;
  function targets(nowKg, goalKg) {
    return { kcal: Math.max(KCAL_MIN, Math.round((nowKg * 25 - 500) / 10) * 10), protein: Math.round(goalKg * 1.6) };
  }
  const validKg = v => Number.isFinite(v) && v >= 30 && v <= 250;

  // R-32: won for one read (Sonnet 5.5: $2 in / $10 out per 1M tokens, 1,400 won per $).
  const PRICE = { in: 2, out: 10 }, WON = 1400;
  function costWon(usage) {
    if (!usage) return null;
    const usd = ((usage.input_tokens || 0) * PRICE.in + (usage.output_tokens || 0) * PRICE.out) / 1e6;
    return usd * WON;
  }
  const costLabel = w => w == null ? '' : w < 1 ? '1원 미만' : `약 ${Math.round(w).toLocaleString('ko-KR')}원`;

  // R-42: lift rows from the form → rows filled in all three fields; partial rows are an error.
  const num = v => { const s = String(v ?? '').trim().replace(',', '.'); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : NaN; };
  function saveLifts(rows) {
    const out = [];
    for (const r of rows) {
      const v = [num(r.kg), num(r.reps), num(r.sets)];
      if (v.every(x => x === null)) continue;
      if (v.some(x => x === null || Number.isNaN(x))) return { ok: false, err: 'partial' };
      out.push({ name: r.name, kg: v[0], reps: v[1], sets: v[2] });
    }
    return out.length ? { ok: true, rows: out } : { ok: false, err: 'empty' };
  }

  // R-61: rebuild import data from known fields only. Returns null when the file is not ours.
  const isDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const isT = s => typeof s === 'string' && !Number.isNaN(Date.parse(s));
  const isNum = v => typeof v === 'number' && Number.isFinite(v);
  const str = (s, n) => typeof s === 'string' && s.trim() && s.length <= n;
  function validateImport(text) {
    let f;
    try { f = JSON.parse(text); } catch { return null; }
    if (!f || f.app !== 'diet-coach' || f.v !== 1 || typeof f.data !== 'object' || !f.data) return null;
    const d = f.data, s = d.set;
    if (!s || !isDay(s.start) || !validKg(s.startKg) || !validKg(s.goalKg) || !(s.end === null || isDay(s.end))
      || !isNum(s.kcal) || s.kcal < KCAL_MIN || !isNum(s.protein) || s.protein < 1
      || !Array.isArray(s.lifts) || !s.lifts.length || s.lifts.length > 15 || !s.lifts.every(n => str(n, 20))) return null;
    const weights = {};
    for (const [k, v] of Object.entries(d.weights || {})) { if (!isDay(k) || !validKg(v)) return null; weights[k] = v; }
    const arr = (a, ok) => Array.isArray(a ?? []) && (a ?? []).every(ok) ? (a ?? []) : null;
    const meals = arr(d.meals, m => str(m.id, 40) && isT(m.t) && str(m.name, 40) && isNum(m.kcal) && m.kcal >= 0 && isNum(m.protein) && m.protein >= 0);
    const cardio = arr(d.cardio, c => str(c.id, 40) && isT(c.t) && isNum(c.kcal) && c.kcal >= 1);
    const lifts = arr(d.lifts, l => str(l.id, 40) && isDay(l.day) && str(l.name, 20) && isNum(l.kg) && isNum(l.reps) && isNum(l.sets));
    if (!meals || !cardio || !lifts) return null;
    const mark = d.mark && (d.mark.kind === 'start' || d.mark.kind === 'end') && isT(d.mark.t) ? { kind: d.mark.kind, t: d.mark.t } : null;
    return {
      v: 1,
      set: { start: s.start, startKg: s.startKg, goalKg: s.goalKg, end: s.end, kcal: s.kcal, protein: s.protein, lifts: s.lifts.slice() },
      weights,
      meals: meals.map(m => ({ id: m.id, t: m.t, name: m.name, kcal: m.kcal, protein: m.protein })),
      cardio: cardio.map(c => ({ id: c.id, t: c.t, kcal: c.kcal })),
      lifts: lifts.map(l => ({ id: l.id, day: l.day, name: l.name, kg: l.kg, reps: l.reps, sets: l.sets })),
      mark,
    };
  }

  const LIFTS = ['인클라인 덤벨 프레스', '어시스트 턱걸이', '스쿼트', '시티드로우', '루마니안 데드리프트', '사이드 레터럴 레이즈', '벤트오버 레터럴 레이즈'];

  const api = { H, ymd, parseDay, addDays, dayOf, md, dayLabel, fastState, planEnd, planKg, lead, targets, KCAL_MIN, validKg, costWon, costLabel, num, saveLifts, validateImport, LIFTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Rules = api;
})(typeof window !== 'undefined' ? window : globalThis);
