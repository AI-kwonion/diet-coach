// diet-coach: screens, browser storage, photo/text reading. Spec ids (V01, R-11 …) refer to detail_standalone.md.
// CSP has no 'unsafe-inline': no inline handlers or style attributes; events are delegated, widths set via CSSOM.
const R = window.Rules, $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = n => Math.round(n).toLocaleString('ko-KR');
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const dur = ms => { const m = Math.max(0, Math.floor(ms / 60000)); return `${Math.floor(m / 60)}:${pad(m % 60)}`; };
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
const KD = 'dc.data', KK = 'dc.key';
const SAVE_FAIL = '이 브라우저에 저장할 수 없어요. 내보내기로 기록을 챙겨 주세요';

const S = { d: null, key: '', demo: false, view: 'start', draft: null, lifts: null, err: '', chips: [], readCtl: null };

// ---------- storage ----------
function load() {
  try { const d = JSON.parse(localStorage.getItem(KD)); S.d = d && d.v === 1 && d.set ? d : null; } catch { S.d = null; }
  try { S.key = localStorage.getItem(KK) || ''; } catch { S.key = ''; }
}
function save() {
  if (S.demo) return true; // R-50: example data never touches storage
  try { localStorage.setItem(KD, JSON.stringify(S.d)); navigator.storage?.persist?.(); return true; }
  catch { toast(SAVE_FAIL); return false; }
}
let toastT;
function toast(msg, undo) {
  const t = $('toast');
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button class="btn sm" data-act="undo">되돌리기</button>' : ''}`;
  t.hidden = false; S.undo = undo || null;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; S.undo = null; }, 5000);
}

// ---------- helpers on today's data ----------
const today = () => R.dayOf(new Date());
const mealsOn = day => S.d.meals.filter(m => R.dayOf(m.t) === day).sort((a, b) => a.t < b.t ? -1 : 1);
const sum = (a, k) => a.reduce((s, x) => s + (x[k] || 0), 0);
function lastLifts(before) { // latest record per lift name on a day before `before`
  const out = {};
  for (const l of S.d.lifts) if (l.day < before && (!out[l.name] || out[l.name].day < l.day)) out[l.name] = l;
  return out;
}
function recentFoods() { // V02-E04: most eaten in 14 days, top 6
  const from = R.addDays(today(), -13), by = {};
  for (const m of S.d.meals) if (R.dayOf(m.t) >= from) { const b = by[m.name] ||= { n: 0, m }; b.n++; if (m.t > b.m.t) b.m = m; }
  return Object.values(by).sort((a, b) => b.n - a.n || (a.m.t < b.m.t ? 1 : -1)).slice(0, 6).map(b => b.m);
}

// ---------- views ----------
const hdr = (title, back = 'today') => `<div class="hdr"><h2>${title}</h2><button class="close" data-act="go" data-to="${back}" aria-label="닫기">✕</button></div>`;
const demoBand = () => S.demo ? '<div class="band demo"><span>예시 데이터 보는 중</span><button class="btn sm ghost" data-act="leave">나가기</button></div>' : '';
const bar = pct => `<div class="bar"><i data-w="${Math.max(0, Math.min(100, pct))}"></i></div>`;

function vToday() {
  const now = new Date(), day = R.dayOf(now), d = S.d, set = d.set;
  const fs = R.fastState(d.meals, now, d.mark);
  let fast;
  if (fs.mode === 'fast') fast = `<span class="lbl">공복</span><div class="big">${dur(fs.elapsed)}</div>
    <p>${fs.left > 0 ? `${hm(fs.canEatAt)}부터 먹어도 돼요` : '먹어도 돼요'}</p>${bar(fs.elapsed / (16 * R.H) * 100)}
    <button class="btn sm ghost" data-act="mark" data-k="end">공복 끝</button>`;
  else if (fs.mode === 'eat') fast = `<span class="lbl">먹는 시간 ${hm(fs.until)}까지</span><div class="big">${dur(fs.left)}</div><p>남음</p>
    <button class="btn sm ghost" data-act="mark" data-k="start">공복 시작</button>`;
  else fast = `<span class="lbl">공복</span><p>먹은 기록이 생기면 공복을 재기 시작해요</p>
    <button class="btn sm ghost" data-act="mark" data-k="start">공복 시작</button>`;

  const meals = mealsOn(day), kcal = sum(meals, 'kcal'), prot = sum(meals, 'protein');
  const kLeft = set.kcal - kcal, pLeft = set.protein - prot; // R-15: cardio not added (DEC-1)
  const w = d.weights[day], cardio = d.cardio.filter(c => R.dayOf(c.t) === day), lifts = d.lifts.filter(l => l.day === day);
  const items = [
    w != null ? `<button class="item" data-act="edit" data-k="weight"><span class="lbl">아침</span><span>몸무게 ${w}kg</span><span></span></button>` : '',
    ...meals.map(m => `<button class="item" data-act="edit" data-k="meal" data-id="${esc(m.id)}"><span class="lbl num">${hm(m.t)}</span><span>${esc(m.name)}</span><span class="num">${fmt(m.kcal)} kcal</span></button>`),
    ...cardio.map(c => `<button class="item" data-act="edit" data-k="cardio" data-id="${esc(c.id)}"><span class="lbl num">${hm(c.t)}</span><span>운동</span><span class="num">${fmt(c.kcal)} kcal</span></button>`),
    lifts.length ? `<button class="item" data-act="go" data-to="lifts"><span class="lbl">웨이트</span><span>웨이트 ${lifts.length}종</span><span></span></button>` : '',
  ].join('');
  return `${demoBand()}
  <div class="hdr"><div><h1>오늘</h1><span class="lbl">${R.dayLabel(day)}</span></div><button class="close" data-act="go" data-to="settings" aria-label="설정">⚙</button></div>
  <section class="card dark">${fast}</section>
  <section class="card orange"><span class="lbl">${fmt(kcal)} / ${fmt(set.kcal)} kcal</span>
    <div class="big">${kLeft >= 0 ? `${fmt(kLeft)} 남음` : `<span class="over">${fmt(-kLeft)} 넘음</span>`}</div>${bar(kcal / set.kcal * 100)}</section>
  <section class="card"><div class="row"><span class="lbl">단백질 ${fmt(prot)} / ${fmt(set.protein)}g</span><b>${pLeft > 0 ? `${fmt(pLeft)}g 남음` : '다 채움'}</b></div>${bar(prot / set.protein * 100)}</section>
  ${items ? `<section class="card list">${items}</section>`
    : '<section class="card empty"><b>아직 넣은 게 없어요</b><span class="lbl">아침이면 몸무게부터 넣어 주세요</span></section>'}
  ${graph(day)}`;
}

function graph(day) { // R-14
  const { set, weights } = S.d, days = Object.keys(weights).filter(k => k <= day).sort();
  if (!days.length) return '';
  const last = set.end && set.end > day ? set.end : R.addDays(day, 7);
  const x0 = R.parseDay(set.start < days[0] ? set.start : days[0]), span = Math.max(1, (R.parseDay(last) - x0) / 864e5);
  const ys = [...days.map(k => weights[k]), set.startKg, set.goalKg];
  const lo = Math.min(...ys) - 0.5, hi = Math.max(...ys) + 0.5;
  const X = k => 8 + (R.parseDay(k) - x0) / 864e5 / span * 304, Y = v => 8 + (hi - v) / (hi - lo) * 164;
  const plan = set.end ? `${X(set.start)},${Y(set.startKg)} ${X(set.end)},${Y(set.goalKg)}` : `${X(set.start)},${Y(set.goalKg)} ${X(last)},${Y(set.goalKg)}`;
  const lead = R.lead(set, weights, day);
  const msg = lead == null ? '' : lead > 0 ? `계획보다 ${lead}kg 앞섬` : lead < 0 ? `계획보다 ${-lead}kg 뒤짐` : '계획대로';
  return `<section class="card"><div class="row"><span class="lbl">계획선 · 목표 ${set.goalKg}kg${set.end ? ` · ${R.md(set.end)}` : ''}</span><b>${msg}</b></div>
  <div class="graph"><svg viewBox="0 0 320 180" role="img" aria-label="${esc(msg)}">
    <polyline points="${plan}" fill="none" stroke="currentColor" stroke-opacity=".4" stroke-dasharray="4 4" stroke-width="2"/>
    ${days.map(k => `<circle cx="${X(k).toFixed(1)}" cy="${Y(weights[k]).toFixed(1)}" r="3.5" fill="#e05d34"/>`).join('')}
  </svg></div></section>`;
}

function vAdd() {
  S.chips = recentFoods();
  const manual = '<button class="btn ghost" data-act="manual">직접 입력</button>';
  const read = S.demo ? '<button class="btn dark" data-act="demoread">예시 사진으로 판독해 보기</button>'
    : S.key ? `<div class="tiles">
        <label class="tile dk">📷 사진 찍기<input type="file" accept="image/*" capture="environment" data-act="photo"></label>
        <label class="tile">🖼 앨범에서<input type="file" accept="image/*" data-act="photo"></label></div>
      <section class="card"><textarea id="txt" class="in" placeholder="예: 점심 김치찌개 한 그릇, 밥 반 공기"></textarea>
        <button class="btn" data-act="readtext">읽기</button></section>` : '';
  return `${demoBand()}${hdr('넣기')}
  ${S.key || S.demo ? read : manual}
  ${S.chips.length ? `<section class="card"><span class="lbl">다시 넣기</span><div class="chips">${S.chips.map((m, i) => `<button class="chip" data-act="chip" data-i="${i}">${esc(m.name)}</button>`).join('')}</div></section>` : ''}
  ${S.key || S.demo ? manual : ''}
  <button class="btn ghost" data-act="go" data-to="lifts">웨이트 적기</button>
  ${!S.key && !S.demo ? '<button class="btn ghost sm" data-act="go" data-to="settings">사진·글 판독을 켜려면 키 넣기</button>' : ''}`;
}

const BANDS = { key: ['키를 확인해 주세요', '판독을 못 했어요. 아래에 직접 적어 주세요'], fail: ['못 읽었어요', '직접 적어 주세요'], later: ['잠시 뒤 다시 해 주세요', '아래에 직접 적을 수 있어요'] };
function vConfirm() {
  const D = S.draft, k = D.kinds;
  const band = D.band ? `<div class="band"><span><b>${BANDS[D.band][0]}</b><br>${BANDS[D.band][1]}</span>${D.band === 'key' ? '<button class="btn sm red" data-act="go" data-to="settings">설정</button>' : ''}</div>` : '';
  const kinds = D.edit ? '' : `<div class="chips">${[['food', '음식'], ['weight', '몸무게'], ['cardio', '운동 kcal']].map(([id, t]) => `<button class="chip${k[id] ? ' on' : ''}" data-act="kind" data-k="${id}">${t}</button>`).join('')}</div>`;
  const foods = k.food ? `<section class="card"><div class="row"><span class="lbl">음식</span><span class="lbl num" id="tot"></span></div>
    ${D.foods.map((f, i) => `<div class="food"><input class="in" data-f="name" data-i="${i}" value="${esc(f.name)}" maxlength="40" placeholder="음식" aria-label="음식 이름">
      <input class="in c" data-f="kcal" data-i="${i}" value="${esc(f.kcal)}" inputmode="numeric" placeholder="kcal" aria-label="kcal">
      <input class="in c" data-f="protein" data-i="${i}" value="${esc(f.protein)}" inputmode="numeric" placeholder="단백질" aria-label="단백질 g">
      <button class="x" data-act="rmfood" data-i="${i}" aria-label="줄 지우기">✕</button></div>`).join('')}
    ${D.edit ? '' : '<button class="btn ghost sm" data-act="addfood">＋ 줄 더하기</button>'}
    <label class="f"><span class="lbl">먹은 시각</span><input class="in" type="time" data-f="time" value="${esc(D.time)}"></label></section>` : '';
  const weight = k.weight ? `<label class="card f"><span class="lbl">몸무게 kg</span><input class="in" data-f="weight" value="${esc(D.weight)}" inputmode="decimal"></label>` : '';
  const cardio = k.cardio ? `<label class="card f"><span class="lbl">운동 kcal</span><input class="in" data-f="cardio" value="${esc(D.cardio)}" inputmode="numeric"></label>` : '';
  return `${demoBand()}${hdr(D.edit ? '고치기' : '확인')}${band}${kinds}
  ${D.alcohol ? '<div class="warn">⚠ 술·액상 칼로리예요</div>' : ''}
  ${D.safe.length ? `<div class="warn">공복 안 깨요: ${esc(D.safe.join(', '))}</div>` : ''}
  ${D.note ? `<p class="lbl">${esc(D.note)}</p>` : ''}
  ${foods}${weight}${cardio}
  ${D.read ? `<p class="lbl">Claude가 어림한 숫자예요. 다르면 고쳐 주세요.${D.cost != null ? `<br>이번 판독 ${R.costLabel(D.cost)}` : ''}</p>` : ''}
  <p class="err" id="cerr"></p>
  <div class="two">${D.edit ? '<button class="btn red" data-act="del">지우기</button>' : D.read ? '<button class="btn ghost" data-act="go" data-to="add">다시 읽기</button>' : '<button class="btn ghost" data-act="go" data-to="add">뒤로</button>'}
    <button class="btn pri" id="csave" data-act="save">저장</button></div>`;
}
function checkDraft() { // returns error text or ''
  const D = S.draft, k = D.kinds;
  if (!k.food && !k.weight && !k.cardio) return '넣을 것을 골라 주세요';
  if (k.food && (!D.foods.length || D.foods.some(f => !String(f.name).trim() || !/^\d+$/.test(f.kcal) || !/^\d+$/.test(f.protein)))) return '음식 이름과 kcal·단백질을 넣어 주세요';
  if (k.food && !/^\d{2}:\d{2}$/.test(D.time)) return '먹은 시각을 넣어 주세요';
  if (k.weight && !R.validKg(R.num(D.weight))) return '몸무게는 30~250kg로 넣어 주세요';
  if (k.cardio && !(/^\d+$/.test(D.cardio) && +D.cardio >= 1)) return '운동 kcal을 넣어 주세요';
  return '';
}
function syncConfirm() {
  const e = checkDraft(), b = $('csave'), m = $('cerr'), t = $('tot');
  if (b) b.disabled = !!e; if (m) m.textContent = e;
  if (t) t.textContent = `${fmt(sum(S.draft.foods.map(f => ({ k: +f.kcal || 0 })), 'k'))} kcal · ${fmt(sum(S.draft.foods.map(f => ({ p: +f.protein || 0 })), 'p'))}g`;
}

function vLifts() {
  const day = today(), set = S.d.set, prev = lastLifts(day), todays = S.d.lifts.filter(l => l.day === day);
  if (!S.lifts) S.lifts = set.lifts.map(name => { const l = todays.find(x => x.name === name) || prev[name]; return { name, kg: l?.kg ?? '', reps: l?.reps ?? '', sets: l?.sets ?? '' }; });
  const allPrev = set.lifts.every(n => prev[n]), lastDay = Object.values(prev).map(l => l.day).sort().pop();
  return `${demoBand()}${hdr('웨이트')}
  <p class="lbl">${lastDay ? `지난번 ${R.md(lastDay)}와 같은 값이에요. 덤벨은 한쪽 무게.` : '처음 한 번만 직접 넣어 주세요'}</p>
  ${allPrev ? '<button class="btn pri" data-act="samelifts">지난번과 같음 · 저장</button>' : ''}
  <div class="lift"><span class="lbl">종목</span><span class="lbl">kg</span><span class="lbl">회</span><span class="lbl">세트</span></div>
  ${S.lifts.map((r, i) => `<div class="lift"><span>${esc(r.name)}</span>${['kg', 'reps', 'sets'].map(f => `<input class="in c" data-l="${f}" data-i="${i}" value="${esc(r[f])}" inputmode="${f === 'kg' ? 'decimal' : 'numeric'}" aria-label="${esc(r.name)} ${f}">`).join('')}</div>`).join('')}
  <p class="err" id="lerr"></p>
  <button class="btn" data-act="savelifts">고친 값으로 저장</button>`;
}

function startFields(nowKg, goalKg) {
  const ok = R.validKg(nowKg) && R.validKg(goalKg);
  const t = ok ? R.targets(nowKg, goalKg) : null, p = ok ? R.planEnd(today(), nowKg, goalKg) : null;
  return { ok, t, end: !ok ? '' : p.end ? `${R.md(p.end)} (${p.weeks}주) · 주 1% 속도` : '목표가 지금보다 높아 종료일이 없어요' };
}
function vStart() {
  return `<h1>diet-coach</h1><p class="lbl">로그인 없이, 기록은 이 브라우저에만 남아요.</p>
  <section class="card"><div class="two">
    <label class="f"><span class="lbl">지금 몸무게 kg</span><input class="in" id="s-now" inputmode="decimal"></label>
    <label class="f"><span class="lbl">목표 몸무게 kg</span><input class="in" id="s-goal" inputmode="decimal"></label></div>
    <div class="two"><label class="f"><span class="lbl">하루 kcal</span><input class="in" id="s-kcal" inputmode="numeric"></label>
    <label class="f"><span class="lbl">단백질 g</span><input class="in" id="s-prot" inputmode="numeric"></label></div>
    <p class="lbl" id="s-end"></p><p class="err" id="serr"></p>
    <button class="btn pri" id="s-go" data-act="start" disabled>시작</button></section>
  <button class="btn dark" data-act="demo">예시 데이터로 둘러보기</button>
  <label class="btn ghost">전에 쓰던 기록 가져오기<input type="file" accept="application/json,.json" data-act="import"></label>`;
}

function vSettings() {
  const s = S.d.set;
  return `${demoBand()}${hdr('설정')}
  <section class="card"><div class="two">
    <label class="f"><span class="lbl">목표 몸무게 kg</span><input class="in" id="g-goal" value="${s.goalKg}" inputmode="decimal"></label>
    <label class="f"><span class="lbl">종료일</span><input class="in" value="${s.end ? R.md(s.end) : '없음'}" disabled></label></div>
    <div class="two"><label class="f"><span class="lbl">하루 kcal</span><input class="in" id="g-kcal" value="${s.kcal}" inputmode="numeric"></label>
    <label class="f"><span class="lbl">단백질 g</span><input class="in" id="g-prot" value="${s.protein}" inputmode="numeric"></label></div>
    <p class="err" id="gerr"></p><button class="btn" data-act="saveset">목표 저장</button></section>
  <section class="card"><span class="lbl">웨이트 종목</span>
    <div class="list">${s.lifts.map((n, i) => `<div class="row"><span>${esc(n)}</span><button class="x" data-act="rmlift" data-i="${i}" aria-label="${esc(n)} 빼기">✕</button></div>`).join('')}</div>
    <div class="two"><input class="in" id="g-lift" maxlength="20" placeholder="종목 이름" aria-label="새 종목"><button class="btn ghost" data-act="addlift">＋ 종목 더하기</button></div>
    <p class="err" id="lferr"></p></section>
  ${S.demo ? '' : `<section class="card"><span class="lbl">Anthropic 키 (사진·글 판독)</span>
    ${S.key ? '<p>저장됨</p>' : '<input class="in" id="g-key" type="password" autocomplete="off" placeholder="sk-ant-…" aria-label="Anthropic 키"><button class="btn" data-act="savekey">키 저장</button>'}
    <p class="warn">키는 이 기기 브라우저에만 저장돼요. 공용 기기에서는 넣지 마세요. 사용 한도를 걸어 둔 키를 쓰세요</p>
    ${S.key ? '<button class="btn red sm" data-act="delkey">키 지우기</button>' : ''}</section>
  <section class="card"><span class="lbl">백업</span><div class="two">
    <button class="btn ghost" data-act="export">내보내기</button>
    <label class="btn ghost">가져오기<input type="file" accept="application/json,.json" data-act="import"></label></div>
    <p class="lbl">가져오면 지금 기록과 바꿔요</p></section>`}`;
}

const VIEWS = { today: vToday, add: vAdd, confirm: vConfirm, lifts: vLifts, start: vStart, settings: vSettings };
function render() {
  if (!S.d && S.view !== 'start') S.view = 'start';
  $('app').innerHTML = VIEWS[S.view]();
  $('fab').hidden = S.view !== 'today';
  document.querySelectorAll('[data-w]').forEach(e => { e.style.width = `${e.dataset.w}%`; });
  if (S.view === 'confirm') syncConfirm();
}
function go(v) { S.view = v; if (v !== 'lifts') S.lifts = null; render(); scrollTo(0, 0); }

// ---------- drafts ----------
const blank = () => ({ kinds: { food: true, weight: false, cardio: false }, foods: [{ name: '', kcal: '', protein: '' }], time: hm(new Date()), weight: '', cardio: '', alcohol: false, safe: [], note: '', read: false, cost: null, band: null, edit: null });
function editDraft(kind, id) {
  const D = blank(); D.kinds = { food: kind === 'meal', weight: kind === 'weight', cardio: kind === 'cardio' };
  if (kind === 'meal') { const m = S.d.meals.find(x => x.id === id); D.foods = [{ name: m.name, kcal: String(m.kcal), protein: String(m.protein) }]; D.time = hm(m.t); D.edit = { kind, id, t: m.t }; }
  if (kind === 'weight') { D.weight = String(S.d.weights[today()]); D.edit = { kind, id: today() }; }
  if (kind === 'cardio') { const c = S.d.cardio.find(x => x.id === id); D.cardio = String(c.kcal); D.edit = { kind, id, t: c.t }; }
  return D;
}
function readDraft(out, cost) { // A-01 output → confirm draft; R-04 fast-safe items are listed, not saved
  const D = blank(), foods = Array.isArray(out?.foods) ? out.foods : [];
  D.read = true; D.cost = cost;
  D.foods = foods.filter(f => !f.fast_safe).map(f => ({ name: String(f.name || '').slice(0, 40), kcal: String(Math.max(0, Math.round(+f.kcal || 0))), protein: String(Math.max(0, Math.round(+f.protein_g || 0))) }));
  D.safe = foods.filter(f => f.fast_safe).map(f => String(f.name));
  D.weight = out?.weight_kg != null ? String(out.weight_kg) : '';
  D.cardio = out?.cardio_kcal != null ? String(Math.round(out.cardio_kcal)) : '';
  if (/^\d{2}:\d{2}$/.test(out?.time || '')) D.time = out.time;
  D.kinds = { food: D.foods.length > 0, weight: !!D.weight, cardio: !!D.cardio };
  D.alcohol = !!out?.alcohol; D.note = String(out?.note || '');
  if (!D.foods.length) D.foods = [{ name: '', kcal: '', protein: '' }];
  if (!D.kinds.food && !D.kinds.weight && !D.kinds.cardio && !D.safe.length) { D.band = 'fail'; D.kinds.food = true; }
  return D;
}
function atTime(hhmm, base) { // a time today (or on the edited record's date); a future time means yesterday's calendar date
  const now = new Date(), d = base ? new Date(base) : new Date(now);
  const [h, m] = hhmm.split(':').map(Number); d.setHours(h, m, 0, 0);
  if (!base && d - now > 60000) d.setDate(d.getDate() - 1);
  return d.toISOString();
}
function saveDraft() {
  const D = S.draft, k = D.kinds, d = S.d, e = D.edit;
  if (checkDraft()) return syncConfirm();
  const before = JSON.stringify(d);
  if (k.food) {
    const t = atTime(D.time, e?.t);
    const rows = D.foods.map(f => ({ id: newId(), t, name: f.name.trim(), kcal: +f.kcal, protein: +f.protein }));
    if (e) { const i = d.meals.findIndex(x => x.id === e.id); rows[0].id = e.id; d.meals[i] = rows[0]; } else d.meals.push(...rows);
  }
  if (k.weight) d.weights[e?.id || today()] = Math.round(R.num(D.weight) * 10) / 10; // R-20: one per day, overwrite
  if (k.cardio) {
    if (e) d.cardio.find(x => x.id === e.id).kcal = +D.cardio; else d.cardio.push({ id: newId(), t: new Date().toISOString(), kcal: +D.cardio });
  }
  if (!save()) { S.d = JSON.parse(before); return; }
  S.draft = null; go('today');
}
function delDraft() {
  const e = S.draft.edit, d = S.d, before = JSON.stringify(d);
  if (e.kind === 'meal') d.meals = d.meals.filter(x => x.id !== e.id);
  if (e.kind === 'cardio') d.cardio = d.cardio.filter(x => x.id !== e.id);
  if (e.kind === 'weight') delete d.weights[e.id];
  if (!save()) { S.d = JSON.parse(before); return; }
  S.draft = null; go('today');
}

// ---------- reading (A-01) ----------
const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['foods', 'weight_kg', 'cardio_kcal', 'time', 'alcohol', 'note'],
  properties: {
    foods: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'kcal', 'protein_g', 'fast_safe'], properties: { name: { type: 'string' }, kcal: { type: 'integer' }, protein_g: { type: 'integer' }, fast_safe: { type: 'boolean' } } } },
    weight_kg: { type: ['number', 'null'] }, cardio_kcal: { type: ['integer', 'null'] }, time: { type: ['string', 'null'] },
    alcohol: { type: 'boolean' }, note: { type: 'string' },
  },
};
const PROMPT = `너는 다이어트 기록 앱의 입력 판독기다. 사진이나 글에서 먹은 것, 몸무게, 운동 칼로리를 읽는다.
- 음식이 여러 개면 foods에 하나씩. 이름에 양을 붙이고, kcal과 단백질(g)은 보이는 양으로 어림한다.
- fast_safe는 물·블랙커피·차·제로 음료처럼 공복을 깨지 않는 것.
- 체중계 사진이면 weight_kg. 운동 앱 캡처면 소모 칼로리를 cardio_kcal에.
- time은 글에 먹은 시각이 적혀 있을 때만 "HH:MM".
- alcohol은 술이나 주스·라떼·탄산처럼 액상 칼로리가 있을 때 true.
- 없는 것은 null이나 빈 배열. note에는 읽기 어려웠던 점 한 줄, 없으면 빈 문자열.`;
function toJpeg(file) { // longest side 1568px, base64 without the data: prefix
  return new Promise((ok, no) => {
    const u = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1568 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      ok(c.toDataURL('image/jpeg', 0.85).split(',')[1]);
    };
    img.onerror = () => { URL.revokeObjectURL(u); no(new Error('image')); }; img.src = u;
  });
}
async function readInput({ file, text }) {
  $('busy').hidden = false;
  S.readCtl = new AbortController();
  try {
    const content = [];
    if (file) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: await toJpeg(file) } });
    content.push({ type: 'text', text: `지금: ${R.ymd(new Date())} ${hm(new Date())}\n입력: ${file ? '첨부한 사진' : `글 "${text}"`}` });
    const client = new window.Anthropic({ apiKey: S.key, dangerouslyAllowBrowser: true, maxRetries: 1 });
    const res = await client.beta.messages.create({
      model: 'claude-sonnet-5-5', max_tokens: 4000, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      system: PROMPT, output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content }],
    }, { signal: S.readCtl.signal });
    const cost = R.costWon(res.usage), txt = res.content.find(b => b.type === 'text')?.text;
    let out = null;
    if (res.stop_reason !== 'refusal' && txt) try { out = JSON.parse(txt); } catch { out = null; }
    S.draft = readDraft(out, cost);
  } catch (e) {
    if (S.readCtl.signal.aborted) return;
    const st = e?.status;
    S.draft = blank(); S.draft.read = false;
    S.draft.band = st === 401 || st === 403 ? 'key' : !st || st === 429 || st === 529 || st >= 500 ? 'later' : 'fail';
  } finally { $('busy').hidden = true; S.readCtl = null; }
  go('confirm');
}

// ---------- import / export (R-60, R-61) ----------
function exportFile() {
  const blob = new Blob([JSON.stringify({ app: 'diet-coach', v: 1, exportedAt: new Date().toISOString(), data: S.d }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `diet-coach-${today()}.json`;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function importFile(file) {
  const bad = '이 앱에서 내보낸 파일이 아니에요';
  const data = file && file.size <= 1e6 ? R.validateImport(await file.text()) : null;
  if (!data) return toast(bad);
  if (S.d && !confirm('지금 기록이 사라져요. 가져올까요?')) return;
  const before = S.d; S.d = data;
  if (!save()) { S.d = before; return; }
  go('today');
}

// ---------- events ----------
function num(id) { return R.num($(id)?.value); }
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b || b.tagName === 'INPUT') return;
  const a = b.dataset.act, i = +b.dataset.i, d = S.d;
  if (a === 'go') return go(b.dataset.to);
  if (a === 'stop') return S.readCtl?.abort();
  if (a === 'undo') { S.undo?.(); $('toast').hidden = true; return; }
  if (a === 'leave') { S.demo = false; load(); return go(S.d ? 'today' : 'start'); }
  if (a === 'demo') { S.demo = true; S.d = window.Demo.build(new Date()); return go('today'); }
  if (a === 'mark') {
    const prev = d.mark; d.mark = { kind: b.dataset.k, t: new Date().toISOString() };
    if (!save()) { d.mark = prev; return; }
    render(); return toast(b.dataset.k === 'start' ? '공복을 시작했어요' : '공복을 끝냈어요', () => { d.mark = prev; save(); render(); });
  }
  if (a === 'manual') { S.draft = blank(); return go('confirm'); }
  if (a === 'chip') { const m = S.chips[i]; S.draft = blank(); S.draft.foods = [{ name: m.name, kcal: String(m.kcal), protein: String(m.protein) }]; return go('confirm'); }
  if (a === 'edit') { S.draft = editDraft(b.dataset.k, b.dataset.id); return go('confirm'); }
  if (a === 'demoread') { $('busy').hidden = false; return setTimeout(() => { $('busy').hidden = true; S.draft = readDraft(window.Demo.READ, null); go('confirm'); }, 800); } // R-51
  if (a === 'readtext') { const t = $('txt').value.trim(); return t && readInput({ text: t }); }
  if (a === 'kind') { S.draft.kinds[b.dataset.k] = !S.draft.kinds[b.dataset.k]; return render(); }
  if (a === 'rmfood') { S.draft.foods.splice(i, 1); if (!S.draft.foods.length) S.draft.kinds.food = false; return render(); }
  if (a === 'addfood') { S.draft.foods.push({ name: '', kcal: '', protein: '' }); return render(); }
  if (a === 'save') return saveDraft();
  if (a === 'del') return delDraft();
  if (a === 'samelifts' || a === 'savelifts') { // R-41, R-42
    const day = today(), prev = lastLifts(day);
    const rows = a === 'samelifts' ? d.set.lifts.map(n => ({ name: n, ...prev[n] })) : S.lifts;
    const r = R.saveLifts(rows);
    if (!r.ok) { $('lerr').textContent = r.err === 'partial' ? 'kg·회·세트를 모두 넣거나 비워 주세요' : '한 종목 이상 넣어 주세요'; return; }
    const before = d.lifts;
    d.lifts = d.lifts.filter(l => l.day !== day).concat(r.rows.map(x => ({ id: newId(), day, ...x })));
    if (!save()) { d.lifts = before; return; }
    return go('today');
  }
  if (a === 'start') {
    const now = num('s-now'), goal = num('s-goal'), kcal = num('s-kcal'), prot = num('s-prot');
    if (!R.validKg(now) || !R.validKg(goal)) return;
    if (!(Number.isInteger(kcal) && kcal >= R.KCAL_MIN)) { $('serr').textContent = `하루 kcal은 ${fmt(R.KCAL_MIN)} 이상으로 넣어 주세요`; return; }
    if (!(Number.isInteger(prot) && prot >= 1)) { $('serr').textContent = '단백질을 넣어 주세요'; return; }
    const start = today(), set = { start, startKg: now, goalKg: goal, end: R.planEnd(start, now, goal).end, kcal, protein: prot, lifts: R.LIFTS.slice() };
    S.d = { v: 1, set, weights: { [start]: now }, meals: [], cardio: [], lifts: [], mark: null };
    if (!save()) { S.d = null; return; }
    return go('today');
  }
  if (a === 'saveset') {
    const goal = num('g-goal'), kcal = num('g-kcal'), prot = num('g-prot');
    const err = !R.validKg(goal) ? '목표 몸무게는 30~250kg로 넣어 주세요' : !(Number.isInteger(kcal) && kcal >= R.KCAL_MIN) ? `하루 kcal은 ${fmt(R.KCAL_MIN)} 이상으로 넣어 주세요` : !(Number.isInteger(prot) && prot >= 1) ? '단백질을 넣어 주세요' : '';
    if (err) { $('gerr').textContent = err; return; }
    const before = { ...d.set };
    Object.assign(d.set, { goalKg: goal, kcal, protein: prot, end: R.planEnd(d.set.start, d.set.startKg, goal).end }); // start date/weight stay
    if (!save()) { d.set = before; return; }
    toast('저장했어요'); return render();
  }
  if (a === 'rmlift' || a === 'addlift') { // R-40
    const list = d.set.lifts.slice();
    if (a === 'rmlift') { if (list.length <= 1) { $('lferr').textContent = '종목은 1개 이상이어야 해요'; return; } list.splice(i, 1); }
    else {
      const n = $('g-lift').value.trim();
      const err = !n ? '종목 이름을 넣어 주세요' : n.length > 20 ? '20자까지예요' : list.includes(n) ? '이미 있는 종목이에요' : list.length >= 15 ? '종목은 15개까지예요' : '';
      if (err) { $('lferr').textContent = err; return; }
      list.push(n);
    }
    const before = d.set.lifts; d.set.lifts = list;
    if (!save()) d.set.lifts = before;
    return render();
  }
  if (a === 'savekey') {
    const k = $('g-key').value.trim(); if (!k) return;
    try { localStorage.setItem(KK, k); S.key = k; } catch { return toast(SAVE_FAIL); }
    return render();
  }
  if (a === 'delkey') { try { localStorage.removeItem(KK); } catch { /* nothing stored */ } S.key = ''; return render(); }
  if (a === 'export') return exportFile();
});
document.addEventListener('change', e => {
  const t = e.target, a = t.dataset?.act, f = t.files?.[0];
  if (!f) return;
  t.value = '';
  if (a === 'photo') readInput({ file: f });
  if (a === 'import') importFile(f);
});
document.addEventListener('input', e => {
  const t = e.target, D = S.draft;
  if (t.dataset.f && D) {
    const f = t.dataset.f;
    if (f === 'time' || f === 'weight' || f === 'cardio') D[f] = t.value; else D.foods[+t.dataset.i][f] = t.value;
    return syncConfirm();
  }
  if (t.dataset.l && S.lifts) { S.lifts[+t.dataset.i][t.dataset.l] = t.value; return; }
  if (t.id === 's-now' || t.id === 's-goal') {
    const r = startFields(num('s-now'), num('s-goal'));
    if (r.ok) { $('s-kcal').value = r.t.kcal; $('s-prot').value = r.t.protein; }
    $('s-end').textContent = r.end; $('s-go').disabled = !r.ok;
  }
});

load();
S.view = S.d ? 'today' : 'start';
render();
setInterval(() => { if (S.view === 'today') render(); }, 60000);
