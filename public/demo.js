// Example data for "둘러보기": a made-up person (72→64kg), 14 days ending today. Lives in memory only (R-50).
// A script, not JSON: CSP connect-src allows only api.anthropic.com, so fetch('demo.json') would be blocked.
(function () {
  const R = window.Rules;
  const MEALS = [
    ['그릭요거트 200g + 블루베리', 210, 18], ['닭가슴살 샐러드', 380, 36], ['현미밥 반 공기 + 고등어구이', 520, 32],
    ['두부 부침 + 김치', 330, 22], ['연어 포케', 560, 34], ['삶은 달걀 2개', 150, 12], ['소고기 미역국 + 잡곡밥', 540, 30],
    ['프로틴 쉐이크', 160, 25], ['닭가슴살 소시지 2개', 220, 24], ['비빔밥 (밥 반)', 480, 20],
  ];
  const READ = {
    foods: [{ name: '연어 포케 (밥 반)', kcal: 560, protein_g: 34, fast_safe: false }, { name: '아메리카노', kcal: 5, protein_g: 0, fast_safe: true }],
    weight_kg: null, cardio_kcal: null, time: null, alcohol: false, note: '',
  };
  function build(now) {
    const today = R.dayOf(now), start = R.addDays(today, -13);
    const set = { start, startKg: 72, goalKg: 64, kcal: 1300, protein: 102, lifts: R.LIFTS.slice() };
    set.end = R.planEnd(start, 72, 64).end;
    const d = { v: 1, set, weights: {}, meals: [], cardio: [], lifts: [], mark: null };
    const at = (day, h, m) => { const x = R.parseDay(day); x.setHours(h, m, 0, 0); return x.toISOString(); };
    for (let i = 0; i < 14; i++) {
      const day = R.addDays(start, i), w = 72 - i * 0.15 - (i % 3 === 1 ? 0.3 : i % 4 === 2 ? -0.2 : 0);
      d.weights[day] = Math.round(w * 10) / 10;
      const last = i === 13;
      const slots = last ? [[12, 10]] : [[12, 0], [15, 30], [19, 20]];
      slots.forEach(([h, m], j) => {
        const t = at(day, h, m);
        if (new Date(t) > now) return;
        const [name, kcal, protein] = MEALS[(i * 3 + j) % MEALS.length];
        d.meals.push({ id: `demo-${i}-${j}`, t, name, kcal, protein });
      });
      if (i % 3 === 0 && !last) d.cardio.push({ id: `demo-c${i}`, t: at(day, 7, 0), kcal: 280 });
      if (i % 2 === 1) R.LIFTS.forEach((name, k) => d.lifts.push({ id: `demo-l${i}-${k}`, day, name, kg: k === 1 ? -25 : [14, 0, 50, 45, 50, 6, 5][k], reps: 10, sets: 3 }));
    }
    return d;
  }
  window.Demo = { build, READ };
})();
