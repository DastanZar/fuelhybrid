'use strict';
/* FuelHybrid personal v0.1 — local-first PWA. No server: state lives in localStorage.
   Data honesty rules (from Cronometer teardown): unknown nutrient = null -> shown as "—",
   never summed as 0 without a partial marker. Food sources are labelled on every result. */

const LS_KEY = 'fuelhybrid.v1';
const MEALS = ['Pre-workout', 'Breakfast', 'Lunch', 'Snack', 'Dinner'];
const MEAL_TIME = { 'Pre-workout': '5:45 am', 'Breakfast': '8:00 am', 'Lunch': '1:00 pm', 'Snack': '5:00 pm', 'Dinner': '8:15 pm' };
const DEFAULT_TARGETS = { kcal: 2000, p: 148, c: 220, f: 58, fib: 45, na: 2300, k: 3500, ca: 1000, fe: 18, mg: 420, fol: 400, b12: 2.4, d: 15, vitc: 90 };
const PROTOCOL_TARGETS = { kcal: 2000, p: 148, c: 220, f: 58, fib: 45, na: 2300, k: 3500, ca: 1000, fe: 18, mg: 420, fol: 400, b12: 2.4, d: 15, vitc: 90 };
const MACRO_KEYS = ['kcal', 'p', 'c', 'f', 'fib', 'sug', 'sat'];
const MICROS = [
  { key: 'na', label: 'Sodium (max)', unit: 'mg', limit: true },
  { key: 'k', label: 'Potassium', unit: 'mg' },
  { key: 'ca', label: 'Calcium', unit: 'mg' },
  { key: 'fe', label: 'Iron', unit: 'mg' },
  { key: 'mg', label: 'Magnesium', unit: 'mg' },
  { key: 'fol', label: 'Folate', unit: 'µg' },
  { key: 'b12', label: 'Vitamin B12', unit: 'µg' },
  { key: 'd', label: 'Vitamin D', unit: 'µg' },
  { key: 'vitc', label: 'Vitamin C', unit: 'mg' },
];
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const r1 = (v) => (v === null || v === undefined ? '—' : (Math.round(v * 10) / 10).toString());
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

function todayKey(offsetDays = 0) {
  const d = new Date(); d.setDate(d.getDate() + offsetDays);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function prettyDay(key) {
  const d = new Date(key + 'T12:00:00');
  const label = d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  return key === todayKey() ? `Today · ${label}` : label;
}

let state = load();
let viewDate = todayKey();
/* One meal, everywhere: auto-picked by time of day, synced across all tabs. */
function mealForNow() { const h = new Date().getHours(); return h < 6 ? 'Pre-workout' : h < 11 ? 'Breakfast' : h < 16 ? 'Lunch' : h < 19 ? 'Snack' : 'Dinner'; }
let currentMeal = mealForNow();
function setMeal(m) {
  currentMeal = m;
  for (const id of ['mealSelSearch', 'mealSelBarcode', 'mealSelVoice', 'mealSelPhoto']) { const el = $(id); if (el) el.value = m; }
}
function showToast(msg) {
  const t = $('toast'); if (!t) return;
  t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(showToast._h); showToast._h = setTimeout(() => t.classList.add('hidden'), 2300);
}
let pendingPhoto = null; // dataURL thumb waiting to be attached
let scanStream = null, scanTimer = null;

function load() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && typeof s === 'object') {
        s.targets = { ...DEFAULT_TARGETS, ...(s.targets || {}) };
        if (s.targets.c === 90) s.targets.c = DEFAULT_TARGETS.c; // heal v1 duplicate-key bug: vitamin-C target (90) overwrote carbs
        s.days = s.days || {}; s.customFoods = s.customFoods || []; s.usdaKey = s.usdaKey || ''; s.welcomed = !!s.welcomed;
        s.recipes = Array.isArray(s.recipes) ? s.recipes : []; s.fasting = s.fasting || null; s.lastFast = s.lastFast || null;
        return s;
      }
    }
  } catch (e) { /* corrupted storage -> fresh state, keep a backup */ 
    try { localStorage.setItem(LS_KEY + '.backup', localStorage.getItem(LS_KEY) || ''); } catch (_) {}
  }
  return { targets: { ...PROTOCOL_TARGETS }, days: {}, customFoods: [], usdaKey: '', welcomed: false, recipes: [], fasting: null, lastFast: null };
}
function save() { try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) { alert('Storage full or blocked in this browser. Export your JSON now.'); } }
function dayData(key) {
  if (!state.days[key]) state.days[key] = { meals: Object.fromEntries(MEALS.map((m) => [m, []])), waterMl: 0, weightKg: null, activity: [] };
  const d = state.days[key];
  d.meals = { ...Object.fromEntries(MEALS.map((m) => [m, []])), ...d.meals };
  if (!Array.isArray(d.activity)) d.activity = [];
  return d;
}

/* ---------- totals ---------- */
function entryAmounts(e) { // returns {key: value|null} for grams eaten
  const out = {};
  for (const k of [...MACRO_KEYS, ...MICROS.map((m) => m.key)]) {
    const v = e.per100 ? num(e.per100[k]) : null;
    out[k] = (v === null || !e.amountG) ? null : v * e.amountG / 100;
  }
  return out;
}
function dayTotals(key) {
  const totals = {}; const partial = {};
  for (const k of [...MACRO_KEYS, ...MICROS.map((m) => m.key)]) { totals[k] = 0; partial[k] = false; }
  const d = dayData(key);
  for (const meal of MEALS) for (const e of d.meals[meal] || []) {
    const a = entryAmounts(e);
    for (const k of Object.keys(totals)) { if (a[k] === null) partial[k] = true; else totals[k] += a[k]; }
  }
  return { totals, partial };
}

/* ---------- rendering ---------- */
function stepKey(k, n) { const d = new Date(k + 'T12:00:00'); d.setDate(d.getDate() + n); const p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }
function computeStreak() {
  const has = (k) => { const d = state.days[k]; return d && MEALS.some((m) => ((d.meals || {})[m] || []).length); };
  let cursor = todayKey();
  if (!has(cursor)) { cursor = stepKey(cursor, -1); if (!has(cursor)) return 0; }
  let s = 0; while (has(cursor)) { s++; cursor = stepKey(cursor, -1); }
  return s;
}
function renderChromeExtras() {
  const h = new Date().getHours();
  const g = $('greeting'); if (g) g.textContent = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const md = $('mastDate'); if (md) md.textContent = new Date().toLocaleDateString(undefined, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
  const streak = computeStreak();
  const dl = $('dayLabel'); if (dl) dl.textContent = prettyDay(viewDate) + (streak > 1 ? ` · 🔥 ${streak}-day streak` : '');
  const strip = $('weekStrip'); if (!strip) return;
  const cur = new Date(viewDate + 'T12:00:00');
  const monday = new Date(cur); monday.setDate(cur.getDate() - ((cur.getDay() + 6) % 7));
  const p2 = (n) => String(n).padStart(2, '0');
  const keyOf = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const letters = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  strip.innerHTML = '';
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday); d.setDate(monday.getDate() + i);
    const k = keyOf(d);
    const has = state.days[k] && MEALS.some((m) => ((state.days[k].meals || {})[m] || []).length);
    const b = document.createElement('button'); b.type = 'button';
    b.className = 'wday' + (k === viewDate ? ' selected' : '') + (k === todayKey() ? ' today' : '') + (has ? ' has-log' : '');
    b.innerHTML = `<span class="dow">${letters[i]}</span><span class="dnum">${d.getDate()}</span><span class="wdot"></span>`;
    b.setAttribute('aria-label', k);
    b.addEventListener('click', () => { viewDate = k; renderAll(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    strip.appendChild(b);
  }
}
const AVATAR_BG = ['#fdeedd', '#e7f3e0', '#fbe7e4', '#e4ecfb', '#f3e8fb', '#e0f3ef'];
function foodFace(name) {
  const n = String(name || '').toLowerCase();
  const map = [[/egg/, '🥚'], [/paneer|cheese/, '🧀'], [/dal|lentil|moong|toor|masoor|rajma|chana|soya|besan/, '🍲'],
    [/banana/, '🍌'], [/guava|apple|fruit/, '🍎'], [/milk|curd|dahi|yogurt|whey/, '🥛'], [/rice|phulka|roti|atta|bread/, '🍚'],
    [/veg|sabzi|palak|spinach/, '🥦'], [/flax|peanut|oil/, '🥜'], [/coffee|tea/, '☕'], [/chicken|meat/, '🍗'], [/fish/, '🐟']];
  for (const [re, em] of map) if (re.test(n)) return em;
  return '🍽️';
}
function avatarBg(name) { let hh = 0; const s = String(name || 'x'); for (let i = 0; i < s.length; i++) hh = (hh * 31 + s.charCodeAt(i)) >>> 0; return AVATAR_BG[hh % AVATAR_BG.length]; }
function avatarHTML(name) { return `<div class="avatar" style="background:${avatarBg(name)}" aria-hidden="true">${foodFace(name)}</div>`; }

function renderAll() {
  $('dayLabel').textContent = prettyDay(viewDate);
  $('daySub').textContent = viewDate;
  const day = dayData(viewDate);
  const { totals, partial } = dayTotals(viewDate);
  const t = state.targets;
  $('kcalEaten').textContent = Math.round(totals.kcal);
  $('kcalTarget').textContent = t.kcal;
  const left = t.kcal - totals.kcal;
  $('kcalLeft').textContent = left >= 0 ? `${Math.round(left)} kcal left` : `${Math.round(-left)} kcal over`;
  const ring = $('kcalRing');
  if (ring) { const pct = t.kcal ? Math.min(totals.kcal / t.kcal, 1) : 0; ring.style.strokeDashoffset = String(527.8 * (1 - pct)); }
  const leftBig = $('kcalLeftBig'); if (leftBig) leftBig.textContent = Math.round(Math.max(left, 0)).toLocaleString('en-IN');
  $('ringP').textContent = `${Math.round(totals.p)}g`;
  $('ringPTarget').textContent = `${t.p}g`;
  $('protLeft').textContent = totals.p >= t.p ? 'goal reached 🎉' : `${Math.round(t.p - totals.p)}g to go`;
  const bars = [
    ['Protein', totals.p, t.p, 'g'], ['Carbs', totals.c, t.c, 'g'],
    ['Fat', totals.f, t.f, 'g'], ['Fibre', totals.fib, t.fib, 'g'],
  ];
  $('macroBars').innerHTML = bars.map(([label, v, goal, unit]) => {
    const pct = goal ? Math.min(v / goal * 100, 100) : 0;
    const rem = goal - v;
    const remTxt = rem >= 0 ? `${r1(rem)}${unit} left` : `${r1(-rem)}${unit} over`;
    return `<div class="mbar"><span>${label}</span><div class="track"><div class="fill ${v > goal ? 'over' : ''}" style="width:${pct}%"></div></div><span class="muted">${r1(v)} / ${goal}${unit} · ${remTxt}</span></div>`;
  }).join('');
  $('microGrid').innerHTML = MICROS.map((m) => {
    const goal = num(state.targets[m.key]);
    const v = totals[m.key];
    const pct = goal ? Math.min(v / goal * 100, 100) : 0;
    const mark = partial[m.key] ? '+' : '';
    const pctTxt = goal ? (m.limit ? `${Math.round(v / goal * 100)}% of max` : `${Math.round(v / goal * 100)}%`) : '—';
    return `<div class="micro"><strong>${m.label}</strong> <span class="muted">${r1(v)}${mark} ${m.unit}</span>
      <div class="track"><div class="fill ${m.limit && v > goal ? 'over' : ''}" style="width:${pct}%"></div></div>
      <span class="muted small">${pctTxt}${goal ? ` of ${goal}${m.unit}` : ''}${partial[m.key] ? ' · incomplete data+' : ''}</span></div>`;
  }).join('');
  renderDiary();
  $('waterLabel').textContent = day.waterMl || 0;
  $('weightInput').value = day.weightKg ?? '';
  drawWeightChart();
  fillTargetsForm();
  $('usdaKey').value = state.usdaKey || '';
  renderChromeExtras();
  renderQuickRow();
  renderWelcome();
  renderFasting();
  renderWeekBars();
  renderActivity();
  renderCustomLists();
}
function shortName(name) { const s = String(name || '').split(' — ')[0]; return s.length > 26 ? s.slice(0, 25) + '…' : s; }
function renderQuickRow() {
  const box = $('quickRow'); if (!box) return;
  const seen = new Map();
  for (const key of Object.keys(state.days).sort().reverse()) {
    const d = state.days[key];
    for (const m of MEALS) for (const e of (d.meals[m] || [])) {
      if (e.photo || seen.has(e.name)) continue;
      seen.set(e.name, { name: e.name, amountG: e.amountG, per100: e.per100, source: e.source });
    }
  }
  const top = [...seen.values()].slice(0, 8);
  box.innerHTML = top.length
    ? `<div class="muted small" style="margin:6px 2px 0">Quick-add recent</div><div class="quickrow">${top.map((f, i) => `<button type="button" class="qchip" data-i="${i}"><span>${esc(shortName(f.name))}</span><span class="qk">${Math.round((f.per100.kcal || 0) * f.amountG / 100)} kcal · ${f.amountG}g</span></button>`).join('')}</div>`
    : '';
  box.querySelectorAll('.qchip').forEach((btn) => btn.addEventListener('click', () => {
    const f = top[Number(btn.dataset.i)]; if (f) addEntry(currentMeal, f, f.amountG);
  }));
}
function renderWelcome() {
  const card = $('welcomeCard'); if (!card) return;
  const hasAny = Object.values(state.days).some((d) => MEALS.some((m) => ((d.meals || {})[m] || []).length));
  card.classList.toggle('hidden', hasAny || state.welcomed);
}
function renderDiary() {
  const day = dayData(viewDate);
  $('diary').innerHTML = MEALS.map((meal) => {
    const entries = day.meals[meal] || [];
    const mTotals = { kcal: 0, p: 0, c: 0, f: 0 };
    for (const e of entries) { const a = entryAmounts(e); for (const k of Object.keys(mTotals)) if (a[k] !== null) mTotals[k] += a[k]; }
    const rows = entries.map((e, ei) => {
      const a = entryAmounts(e);
      const mac = e.photo ? 'photo only — macros not estimated yet' :
        [`${r1(a.kcal)} kcal`, `P ${r1(a.p)}`, `C ${r1(a.c)}`, `F ${r1(a.f)}g`].map((s) => `<span class="mchunk">${s}</span>`).join(' · ');
      return `<div class="entry" data-id="${e.id}">
        ${e.photo ? `<img src="${esc(e.photo)}" alt="Meal photo">` : `<span class="idx">${String(ei + 1).padStart(2, '0')}</span>`}
        <div class="ename"><strong>${esc(e.name)}</strong><div class="muted small">${esc(e.caption || '')}</div></div>
        <div class="emac">${e.photo ? mac : mac}</div>
        ${e.photo ? '' : `<input type="number" class="grams" value="${e.amountG}" min="0" step="any" aria-label="grams">`}
        <span class="muted small">${e.photo ? '' : 'g'}</span>
        <span class="src">${esc(e.source || 'custom')}</span>
        <button type="button" class="del ghost" aria-label="Delete entry">✕</button></div>`;
    }).join('');
    return `<div class="meal"><h3><span>${meal} <span class="muted small" style="font-family:var(--sans)">· ${MEAL_TIME[meal] || ''}</span></span><span class="msum">${Math.round(mTotals.kcal)} kcal · P ${r1(mTotals.p)}g</span><button type="button" class="meal-add" data-meal="${meal}">＋ Add</button></h3>
      ${rows || '<p class="muted small">Nothing logged yet.</p>'}</div>`;
  }).join('');
  // wire diary edits (event delegation, re-attached after each render)
  document.querySelectorAll('#diary .entry').forEach((row) => {
    const id = row.dataset.id;
    const find = () => { const d = dayData(viewDate); for (const m of MEALS) { const i = (d.meals[m] || []).findIndex((x) => x.id === id); if (i >= 0) return { meal: m, i }; } return null; };
    const del = row.querySelector('.del');
    if (del) del.addEventListener('click', () => { const f = find(); if (f) { dayData(viewDate).meals[f.meal].splice(f.i, 1); save(); renderAll(); } });
    const g = row.querySelector('.grams');
    if (g) g.addEventListener('change', () => { const f = find(); const v = parseFloat(g.value); if (f && Number.isFinite(v) && v >= 0) { dayData(viewDate).meals[f.meal][f.i].amountG = v; save(); renderAll(); } });
  });
  document.querySelectorAll('#diary .meal-add').forEach((btn) => btn.addEventListener('click', () => {
    setMeal(btn.dataset.meal);
    $('addSection').scrollIntoView({ behavior: 'smooth' });
    setTimeout(() => { const s = $('searchInput'); if (s) s.focus(); }, 450);
  }));
}
function drawWeightChart() {
  const cv = $('weightChart'); if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, cv.width, cv.height);
  const pts = Object.keys(state.days).filter((k) => num(state.days[k].weightKg) !== null).sort()
    .slice(-21).map((k) => ({ k, w: state.days[k].weightKg }));
  if (pts.length < 2) { ctx.fillStyle = '#8a9484'; ctx.font = '22px system-ui'; ctx.fillText('Log weight on 2+ days to see the trend (judge by 7-day average).', 16, 36); return; }
  const ws = pts.map((p) => p.w); const min = Math.min(...ws) - 0.5, max = Math.max(...ws) + 0.5;
  const X = (i) => 46 + i * (cv.width - 70) / (pts.length - 1);
  const Y = (w) => cv.height - 34 - (w - min) / (max - min) * (cv.height - 60);
  ctx.strokeStyle = '#e9e0cd'; ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) { const y = 26 + i * (cv.height - 60) / 4; ctx.beginPath(); ctx.moveTo(46, y); ctx.lineTo(cv.width - 14, y); ctx.stroke(); }
  ctx.strokeStyle = '#2f8f46'; ctx.lineWidth = 4; ctx.beginPath();
  pts.forEach((p, i) => { i === 0 ? ctx.moveTo(X(i), Y(p.w)) : ctx.lineTo(X(i), Y(p.w)); });
  ctx.stroke();
  ctx.fillStyle = '#22301f'; ctx.font = 'bold 20px system-ui';
  pts.forEach((p, i) => { if (i === 0 || i === pts.length - 1 || i % Math.ceil(pts.length / 5) === 0) ctx.fillText(`${p.w}`, Math.min(X(i) - 12, cv.width - 58), Y(p.w) - 10); });
  ctx.fillStyle = '#8a9484'; ctx.font = '18px system-ui';
  ctx.fillText(`${pts[0].k} → ${pts[pts.length - 1].k} kg · 7-day averages beat daily noise`, 46, cv.height - 6);
}

/* ---------- food sources ---------- */
function localFoods() {
  const seeds = (window.SEED_FOODS || []).map((f) => ({ name: f.name, source: 'seed (IN)', per100: { ...f.per100 }, defaultG: f.qty || 100, servingLabel: f.unit || 'g' }));
  const customs = state.customFoods.map((f) => ({ name: f.name, source: 'mine', per100: { ...f.per100 }, defaultG: 100, servingLabel: 'g' }));
  const recipes = (state.recipes || []).map((r) => ({ name: r.name, source: 'recipe', per100: { ...r.per100 }, defaultG: r.defaultG || 100, servingLabel: 'serving' }));
  return [...customs, ...recipes, ...seeds];
}
function offPer100(n) {
  if (!n) return null;
  const g2mg = (v) => (num(v) === null ? null : num(v) * 1000);
  const kcal = num(n['energy-kcal_100g']) ?? (num(n['energy_100g']) !== null ? num(n['energy_100g']) / 4.184 : null);
  return {
    kcal, p: num(n.proteins_100g), c: num(n.carbohydrates_100g), sug: num(n.sugars_100g),
    f: num(n.fat_100g), sat: num(n['saturated-fat_100g']), fib: num(n.fiber_100g),
    na: num(n.sodium_100g) !== null ? num(n.sodium_100g) * 1000 : (num(n.salt_100g) !== null ? num(n.salt_100g) * 400 : null),
    k: g2mg(n.potassium_100g), ca: g2mg(n.calcium_100g), fe: g2mg(n.iron_100g), mg: g2mg(n.magnesium_100g),
    vitc: (num(n['vitamin-c_100g']) !== null ? num(n['vitamin-c_100g']) * 1000 : null),
    b12: num(n['vitamin-b12_100g']) !== null ? num(n['vitamin-b12_100g']) * 1e6 : null,
    d: num(n['vitamin-d_100g']) !== null ? num(n['vitamin-d_100g']) * 1e6 : null,
    fol: num(n.folate_100g) !== null ? num(n.folate_100g) * 1e6 : null,
  };
}
async function fetchJSON(url) {
  const res = await fetch(url, { headers: { 'Accept': 'application/json' } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}
async function searchOFF(q) {
  const url = 'https://world.openfoodfacts.org/cgi/search.pl?search_terms=' + encodeURIComponent(q) +
    '&search_simple=1&action=process&json=1&page_size=12';
  const d = await fetchJSON(url);
  return (d.products || []).map((p) => ({
    name: [p.product_name, p.brands].filter(Boolean).join(' — ') || '(unnamed product)',
    source: 'OpenFoodFacts', per100: offPer100(p.nutriments),
    defaultG: num(p.serving_quantity) || 100, servingLabel: p.serving_size || 'g',
    code: p.code || '',
  })).filter((f) => f.per100 && f.per100.kcal !== null);
}
async function lookupBarcodeOFF(code) {
  const d = await fetchJSON('https://world.openfoodfacts.org/api/v2/product/' + encodeURIComponent(code) + '.json');
  const p = d && d.product;
  if (!p) return [];
  if (p.code && String(p.code) !== String(code)) return []; // OFF fuzzy fallback must never masquerade as a match
  return [{ name: [p.product_name, p.brands].filter(Boolean).join(' — ') || '(unnamed product)', source: 'OpenFoodFacts', per100: offPer100(p.nutriments), defaultG: num(p.serving_quantity) || 100, servingLabel: p.serving_size || 'g', code }];
}
const USDA_IDS = { kcal: 1008, p: 1003, c: 1005, sug: 2000, f: 1004, sat: 1258, fib: 1079, na: 1093, k: 1092, ca: 1087, fe: 1089, mg: 1090, fol: 1177, b12: 1178, d: 1114, vitc: 1162 };
async function searchUSDA(q) {
  if (!state.usdaKey) return [];
  const url = 'https://api.nal.usda.gov/fdc/v1/foods/search?query=' + encodeURIComponent(q) +
    '&dataType=Foundation,SR%20Legacy&pageSize=8&api_key=' + encodeURIComponent(state.usdaKey);
  const d = await fetchJSON(url);
  return (d.foods || []).map((f) => {
    const per100 = {};
    for (const n of f.foodNutrients || []) for (const [k, id] of Object.entries(USDA_IDS)) if (n.nutrientId === id) per100[k] = num(n.value);
    return { name: f.description || '(USDA food)', source: 'USDA', per100, defaultG: 100, servingLabel: 'g' };
  }).filter((f) => f.per100.kcal !== undefined);
}

function resultCard(food, meal, container) {
  const div = document.createElement('div'); div.className = 'result';
  const mac = `${r1(food.per100.kcal)} kcal · P ${r1(food.per100.p)} · C ${r1(food.per100.c)} · F ${r1(food.per100.f)} g /100g`;
  div.innerHTML = `<div class="rhead"><span class="idx">${esc(food.name.trim().charAt(0).toUpperCase() || '?')}</span><div><span class="rname">${esc(food.name)}</span><span class="src">${esc(food.source)}</span>
    <div class="rmac">${mac}${food.code ? ' · #' + esc(food.code) : ''}</div></div></div>
    <div class="rcontrols"><input type="number" min="0" step="any" value="${food.defaultG}" aria-label="grams">
    <span class="muted small">${esc(food.servingLabel || 'g')}</span><button type="button">Add to ${esc(meal)}</button></div>`;
  const qty = div.querySelector('input');
  div.querySelector('button').addEventListener('click', () => {
    addEntry(meal, food, parseFloat(qty.value) || food.defaultG || 100);
  });
  container.appendChild(div);
}
function addEntry(meal, food, grams) {
  const day = dayData(viewDate);
  day.meals[meal] = day.meals[meal] || [];
  day.meals[meal].push({
    id: uid(), name: food.name, amountG: grams, per100: { ...food.per100 },
    source: food.source, ...(food.photo ? { photo: food.photo, caption: food.caption || '' } : {}),
  });
  save(); renderAll();
  showToast(food.photo ? `📷 Photo added to ${meal}` : `Added ${food.name} · ${grams}g to ${meal} ✓`);
}
function renderResults(list, meal, container, emptyMsg) {
  container.innerHTML = '';
  if (!list.length) { container.innerHTML = `<p class="muted">${esc(emptyMsg || 'No matches. Try fewer words, or “Search online”.')}</p>`; return; }
  list.forEach((f) => resultCard(f, meal, container));
}

/* ---------- search tab ---------- */
async function runSearch(online) {
  const q = $('searchInput').value.trim().toLowerCase();
  const meal = $('mealSelSearch').value;
  const box = $('searchResults');
  if (!q) { renderResults([], meal, box, 'Type a food first.'); return; }
  const local = localFoods().filter((f) => f.name.toLowerCase().includes(q))
    .sort((a, b) => (Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q)))
      || (a.name.toLowerCase().indexOf(q) - b.name.toLowerCase().indexOf(q)));
  renderResults(local, meal, box, 'Searching…');
  if (!online) return;
  box.innerHTML = '<p class="muted">Searching OpenFoodFacts' + (state.usdaKey ? ' + USDA' : '') + '…</p>';
  let onlineResults = [], onlineFailed = false;
  try { onlineResults = onlineResults.concat(await searchOFF(q)); } catch (e) { onlineFailed = true; }
  try { onlineResults = onlineResults.concat(await searchUSDA(q)); } catch (e) { onlineFailed = true; }
  renderResults([...local, ...onlineResults], meal, box, 'No matches anywhere yet. Create it under Custom — it then lives in your diary forever.');
  if (onlineFailed && local.length) box.insertAdjacentHTML('beforeend', '<p class="muted small">⚠ Online search unavailable right now — showing your saved foods.</p>');
}

/* ---------- barcode tab ---------- */
async function runBarcode() {
  const code = $('barcodeInput').value.trim();
  const meal = $('mealSelBarcode').value;
  const box = $('barcodeResult');
  if (!code) { box.innerHTML = '<p class="muted">Enter a barcode first.</p>'; return; }
  box.innerHTML = '<p class="muted">Looking up #' + esc(code) + '…</p>';
  try {
    const found = await lookupBarcodeOFF(code);
    renderResults(found, meal, box, 'Not in OpenFoodFacts yet. Add it under Custom from the packet label — that is exactly how OFF grows.');
  } catch (e) {
    box.innerHTML = '<p class="muted">' + (e.message === 'HTTP 404'
      ? 'Not in OpenFoodFacts yet (#' + esc(code) + '). Add it under Custom from the packet label — that is exactly how OFF grows.'
      : 'Lookup failed (' + esc(e.message) + '). Check the number or your connection.') + '</p>';
  }
}
function stopScan() {
  if (scanTimer) clearInterval(scanTimer); scanTimer = null;
  if (scanStream) scanStream.getTracks().forEach((t) => t.stop()); scanStream = null;
  $('scanVideo').classList.add('hidden');
}
async function startScan() {
  const msg = $('scanMsg');
  if (!('BarcodeDetector' in window)) { msg.textContent = 'Camera barcode detection needs Chrome/Edge on Android or desktop. Type the number instead — same result.'; return; }
  try {
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const video = $('scanVideo'); video.srcObject = scanStream; video.classList.remove('hidden');
    await video.play();
    const detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'] });
    msg.textContent = 'Scanning… point at a barcode.';
    scanTimer = setInterval(async () => {
      try {
        const codes = await detector.detect(video);
        if (codes && codes.length) {
          $('barcodeInput').value = codes[0].rawValue;
          stopScan(); msg.textContent = 'Found: ' + codes[0].rawValue;
          runBarcode();
        }
      } catch (_) { /* frame not ready */ }
    }, 350);
  } catch (e) { msg.textContent = 'Camera unavailable (' + e.message + '). Type the number instead.'; }
}

/* ---------- voice tab ---------- */
const WORD_NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, half: 0.5 };
function parseVoice(text) {
  const raw = String(text || '').trim();
  const t = ' ' + raw.toLowerCase() + ' ';
  const UNIT_G = { banana: 100, apple: 100, guava: 100, paneer: 100, egg: 50, phulka: 40, roti: 40 };
  let grams = null, explicit = false, searchText = raw;
  const g = t.match(/(\d+(?:[.,]\d+)?)\s*(?:grams?|g|ml|millilitres?|milliliters?)\b/);
  if (g) { grams = parseFloat(g[1].replace(',', '.')); explicit = Number.isFinite(grams); }
  else {
    const m = t.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|half|\d+(?:[.,]\d+)?)\s+(banana|apple|guava|paneer|eggs?|phulka|roti)s?\b/);
    if (m) {
      const n = WORD_NUM[m[1]] ?? parseFloat(m[1]);
      const unit = UNIT_G[m[2].replace(/s$/, '')] ?? 100;
      if (Number.isFinite(n)) { grams = n * unit; explicit = true; searchText = m[2].replace(/s$/, ''); }
    }
  }
  if (searchText === raw) {
    searchText = raw.replace(/\d+(?:[.,]\d+)?\s*(grams?|g|ml|millilitres?|milliliters?)\b/gi, '')
      .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|half)\b/gi, '')
      .replace(/\s+/g, ' ').trim();
  }
  return { grams: explicit && Number.isFinite(grams) ? grams : 100, explicit, searchText: searchText || raw };
}
async function runVoiceSearch(meal, text) {
  const { grams, explicit, searchText } = parseVoice(text);
  const box = $('voiceOut');
  box.innerHTML = `<p class="muted">Heard: “${esc(text)}” → searching “${esc(searchText)}”${explicit ? `, pre-filled ${grams}g` : ', serving size pre-filled'}. Tap Add on the right match:</p>`;
  const holder = document.createElement('div'); holder.className = 'results'; box.appendChild(holder);
  let local = localFoods().filter((f) => f.name.toLowerCase().includes(searchText.toLowerCase()));
  if (!local.length) local = localFoods().filter((f) => f.name.toLowerCase().includes(searchText.toLowerCase().split(' ')[0]));
  let online = [];
  try { online = await searchOFF(searchText); } catch (e) { /* offline: local only */ }
  const all = [...local, ...online].map((f) => ({ ...f, defaultG: explicit ? grams : (f.defaultG || 100) }));
  renderResults(all, meal, holder, 'No match for that phrase. Try just the food name, e.g. “paneer”.');
}
function startVoice() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const msg = $('voiceMsg');
  if (!SR) { msg.textContent = 'Speech recognition is not available in this browser (use Chrome/Edge). You can type the same words into Search.'; return; }
  const rec = new SR(); rec.lang = 'en-IN'; rec.interimResults = false; rec.maxAlternatives = 1;
  msg.textContent = 'Listening… speak now.';
  rec.onresult = (ev) => {
    const text = ev.results[0][0].transcript;
    msg.textContent = 'Heard: “' + text + '”';
    runVoiceSearch($('mealSelVoice').value, text);
  };
  rec.onerror = (ev) => { msg.textContent = 'Voice error: ' + ev.error + '. Check mic permission, or type into Search.'; };
  rec.onend = () => { if (msg.textContent === 'Listening… speak now.') msg.textContent = ''; };
  rec.start();
}

/* ---------- photo tab ---------- */
function downscalePhoto(file, cb) {
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = () => {
    const max = 480; const scale = Math.min(1, max / Math.max(img.width, img.height));
    const cv = document.createElement('canvas');
    cv.width = Math.round(img.width * scale); cv.height = Math.round(img.height * scale);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    URL.revokeObjectURL(url);
    cb(cv.toDataURL('image/jpeg', 0.72));
  };
  img.src = url;
}

/* ---------- fasting, week bars, activity, custom foods & recipes (v0.5) ---------- */
function fmtElapsed(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const p = (n) => String(n).padStart(2, '0');
  return `${Math.floor(sec / 3600)}:${p(Math.floor((sec % 3600) / 60))}:${p(sec % 60)}`;
}
function updateFastText() {
  const f = state.fasting; if (!f) return;
  const el = $('fastElapsed'), bar = $('fastBar'), st = $('fastStatus'); if (!el) return;
  const elapsedMs = Date.now() - f.startedAt;
  el.textContent = fmtElapsed(elapsedMs);
  const pct = Math.min(elapsedMs / (f.goalH * 3600000) * 100, 100);
  if (bar) bar.style.width = pct + '%';
  const end = new Date(f.startedAt + f.goalH * 3600000);
  if (st) st.textContent = `${(elapsedMs / 3600000).toFixed(1)}h of ${f.goalH}h · ${pct >= 100 ? 'goal reached 🎉 — end it when ready' : 'ends ' + end.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}
function renderFasting() {
  const idle = $('fastIdle'), run = $('fastRun'); if (!idle || !run) return;
  const f = state.fasting;
  idle.classList.toggle('hidden', !!f);
  run.classList.toggle('hidden', !f);
  document.querySelectorAll('.fast-preset').forEach((b) => b.classList.toggle('active', Number(b.dataset.h) === (state._fastGoalH || 16)));
  const gl = $('fastGoalLabel'); if (gl) gl.textContent = `${state._fastGoalH || 16} hours`;
  const last = $('fastLast');
  if (last) last.textContent = state.lastFast ? `Last fast: ${Number(state.lastFast.hours).toFixed(1)}h · ended ${new Date(state.lastFast.endedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric' })}` : '';
  if (f) updateFastText();
}
function renderWeekBars() {
  const box = $('weekBars'); if (!box) return;
  const target = num(state.targets.kcal) || 2000;
  let html = '';
  for (let i = 6; i >= 0; i--) {
    const k = stepKey(viewDate, -i);
    const d = new Date(k + 'T12:00:00');
    const t = dayTotals(k).totals.kcal;
    const pct = Math.min(t / target * 100, 100);
    html += `<div class="wb${k === todayKey() ? ' today' : ''}${t > target ? ' over' : ''}"><span class="kval">${t ? Math.round(t) : ''}</span><div class="bar" style="height:${Math.max(pct, 3)}%"></div><span class="lbl">${d.toLocaleDateString(undefined, { weekday: 'narrow' })}</span></div>`;
  }
  box.innerHTML = html;
}
function renderActivity() {
  const box = $('activityList'); if (!box) return;
  const list = dayData(viewDate).activity || [];
  box.innerHTML = list.length
    ? list.map((a) => `<span class="achip">🏃 ${esc(a.label)}<button type="button" data-aid="${a.id}" aria-label="Delete activity">✕</button></span>`).join('')
    : '<p class="muted small">No workout logged for this day yet — lifts next to the diet, like people keep asking for.</p>';
  box.querySelectorAll('button[data-aid]').forEach((btn) => btn.addEventListener('click', () => {
    const d = dayData(viewDate); d.activity = (d.activity || []).filter((x) => x.id !== btn.dataset.aid);
    save(); renderAll();
  }));
}
function refreshFoodDatalist() {
  const dl = $('foodList'); if (!dl) return;
  dl.innerHTML = localFoods().map((f) => `<option value="${esc(f.name)}">`).join('');
}
function renderCustomLists() {
  const cl = $('customList');
  if (cl) {
    cl.innerHTML = state.customFoods.length
      ? '<h3 class="subh">My foods</h3>' + state.customFoods.map((f, i) => `<div class="librow"><div class="lname">${esc(f.name)}<div class="lmac">${r1(f.per100.kcal)} kcal · P ${r1(f.per100.p)}g /100g</div></div><button type="button" class="ghost" data-custom-del="${i}">Delete</button></div>`).join('')
      : '';
    cl.querySelectorAll('[data-custom-del]').forEach((b) => b.addEventListener('click', () => { state.customFoods.splice(Number(b.dataset.customDel), 1); save(); renderAll(); }));
  }
  const rl = $('recipeList');
  if (rl) {
    rl.innerHTML = (state.recipes || []).length
      ? '<h3 class="subh">My recipes</h3>' + state.recipes.map((r, i) => `<div class="librow"><span class="idx">${esc(r.name.trim().charAt(0).toUpperCase() || '?')}</span><div class="lname">${esc(r.name)}<div class="lmac">${Math.round((r.per100.kcal || 0) * r.defaultG / 100)} kcal · P ${r1((r.per100.p || 0) * r.defaultG / 100)}g per serving (${r.defaultG}g)</div></div><button type="button" data-recipe-log="${i}">Log</button><button type="button" class="ghost" data-recipe-del="${i}">Delete</button></div>`).join('')
      : '';
    rl.querySelectorAll('[data-recipe-log]').forEach((b) => b.addEventListener('click', () => { const r = state.recipes[Number(b.dataset.recipeLog)]; if (r) addEntry(currentMeal, r, r.defaultG); }));
    rl.querySelectorAll('[data-recipe-del]').forEach((b) => b.addEventListener('click', () => { state.recipes.splice(Number(b.dataset.recipeDel), 1); save(); renderAll(); }));
  }
  refreshFoodDatalist();
}
function recipeRowHTML() {
  return `<div class="rrow"><input class="rfood" list="foodList" placeholder="Ingredient — e.g. Moong dal (dry)"><input class="rgrams" type="number" min="0" step="any" placeholder="grams"><button type="button" class="ghost rdel" aria-label="Remove ingredient">✕</button></div>`;
}
function initRecipeRows() { const box = $('recipeRows'); if (box) box.innerHTML = recipeRowHTML() + recipeRowHTML(); }
function readRecipeRows() {
  const foods = localFoods();
  const byName = new Map(foods.map((f) => [f.name.toLowerCase(), f]));
  const ings = [], missing = [];
  for (const row of document.querySelectorAll('#recipeRows .rrow')) {
    const name = row.querySelector('.rfood').value.trim();
    const g = parseFloat(row.querySelector('.rgrams').value);
    if (!name || !Number.isFinite(g) || g <= 0) continue;
    const food = byName.get(name.toLowerCase()) || foods.find((f) => f.name.toLowerCase().includes(name.toLowerCase()));
    if (!food) { missing.push(name); continue; }
    ings.push({ name: food.name, grams: g, per100: food.per100, source: food.source });
  }
  return { ings, missing };
}
function recipeTotals() {
  const { ings, missing } = readRecipeRows();
  const servings = Math.max(1, parseInt((($('recipeServings') || {}).value || '1'), 10) || 1);
  if (!ings.length) return { ings, missing, servings, perServing: null, per100: null, servingG: 0 };
  const keys = [...MACRO_KEYS, ...MICROS.map((m) => m.key)];
  const totalG = ings.reduce((s, x) => s + x.grams, 0);
  const per100 = {}, perServing = {};
  for (const k of keys) {
    const vals = ings.map((x) => num(x.per100[k]));
    if (vals.some((v) => v === null)) { per100[k] = null; perServing[k] = null; }
    else { const tot = ings.reduce((s, x, i) => s + vals[i] * x.grams / 100, 0); per100[k] = tot / totalG * 100; perServing[k] = tot / servings; }
  }
  return { ings, missing, servings, per100, perServing, servingG: Math.round(totalG / servings * 10) / 10 };
}
function updateRecipePreview() {
  const pv = $('recipePreview'); if (!pv) return;
  const r = recipeTotals();
  if (!r.perServing) { pv.textContent = 'Add ingredients with grams to see per-serving nutrition.'; return; }
  pv.innerHTML = `Per serving (${r.servingG}g): <strong>${Math.round(r.perServing.kcal)} kcal · P ${r1(r.perServing.p)}g · C ${r1(r.perServing.c)}g · F ${r1(r.perServing.f)}g</strong>` + (r.missing.length ? ` · ⚠ not found: ${esc(r.missing.join(', '))}` : '');
}

/* ---------- settings / export ---------- */
function fillTargetsForm() {
  const f = $('targetsForm'); if (!f) return;
  for (const k of ['kcal', 'p', 'c', 'f', 'fib', 'na', 'k', 'ca', 'fe', 'b12', 'd']) {
    if (f.elements[k]) f.elements[k].value = state.targets[k] ?? '';
  }
}
function download(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ---------- init ---------- */
function init() {
  for (const id of ['mealSelSearch', 'mealSelBarcode', 'mealSelVoice', 'mealSelPhoto']) {
    $(id).innerHTML = MEALS.map((m) => `<option>${m}</option>`).join('');
  }
  setMeal(mealForNow());
  for (const id of ['mealSelSearch', 'mealSelBarcode', 'mealSelVoice', 'mealSelPhoto']) {
    $(id).addEventListener('change', (e) => setMeal(e.target.value));
  }
  const dismissWelcome = () => { state.welcomed = true; save(); renderWelcome(); };
  const wGo = $('welcomeGo'); if (wGo) wGo.addEventListener('click', () => { dismissWelcome(); $('addSection').scrollIntoView({ behavior: 'smooth' }); setTimeout(() => $('searchInput').focus(), 450); });
  const wSet = $('welcomeSettings'); if (wSet) wSet.addEventListener('click', () => { dismissWelcome(); $('settingsSection').scrollIntoView({ behavior: 'smooth' }); });
  const wDis = $('welcomeDismiss'); if (wDis) wDis.addEventListener('click', dismissWelcome);
  document.querySelectorAll('.tab').forEach((btn) => btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.tabpanel').forEach((p) => p.classList.toggle('hidden', p.id !== 'tab-' + btn.dataset.tab));
  }));
  const shift = (n) => {
    const d = new Date(viewDate + 'T12:00:00'); d.setDate(d.getDate() + n);
    const p = (x) => String(x).padStart(2, '0');
    viewDate = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; // local, not UTC
    renderAll();
  };
  $('prevDay').addEventListener('click', () => shift(-1));
  $('nextDay').addEventListener('click', () => shift(1));
  $('todayBtn').addEventListener('click', () => { viewDate = todayKey(); renderAll(); });

  const fab = $('fabAdd'); if (fab) fab.addEventListener('click', () => setTimeout(() => { const s = $('searchInput'); if (s) s.focus(); }, 450));
  $('searchInput').addEventListener('input', () => runSearch(false));
  $('searchInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') runSearch(true); });
  $('searchBtn').addEventListener('click', () => runSearch(true));
  $('barcodeBtn').addEventListener('click', runBarcode);
  $('barcodeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') runBarcode(); });
  $('scanBtn').addEventListener('click', startScan);
  $('voiceBtn').addEventListener('click', startVoice);
  $('photoInput').addEventListener('change', (e) => {
    const file = e.target.files[0]; if (!file) return;
    downscalePhoto(file, (dataUrl) => {
      pendingPhoto = dataUrl;
      const prev = $('photoPreview'); prev.src = dataUrl; prev.classList.remove('hidden');
    });
  });
  $('photoAddBtn').addEventListener('click', () => {
    if (!pendingPhoto) { alert('Choose or snap a photo first.'); return; }
    addEntry($('mealSelPhoto').value,
      { name: $('photoCaption').value.trim() || 'Meal photo', source: 'photo', photo: pendingPhoto, caption: 'photo · confirm foods separately', per100: {} }, 0);
    pendingPhoto = null; $('photoPreview').classList.add('hidden'); $('photoInput').value = ''; $('photoCaption').value = '';
  });
  $('customForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const per100 = {};
    for (const k of ['kcal', 'p', 'c', 'f', 'fib']) per100[k] = parseFloat(fd.get(k)) || 0;
    state.customFoods.push({ name: fd.get('name').trim(), per100 });
    save(); e.target.reset(); renderAll(); showToast('Custom food saved ✓ Search its name to log it.');
  });
  document.querySelectorAll('.fast-preset').forEach((b) => b.addEventListener('click', () => { state._fastGoalH = Number(b.dataset.h) || 16; renderFasting(); }));
  $('fastStart').addEventListener('click', () => {
    state.fasting = { startedAt: Date.now(), goalH: state._fastGoalH || 16 };
    save(); renderAll(); showToast(`⏱ Fasting started — ${state.fasting.goalH}h window ✓`);
  });
  $('fastEnd').addEventListener('click', () => {
    if (!state.fasting) return;
    const hours = (Date.now() - state.fasting.startedAt) / 3600000;
    state.lastFast = { hours, endedAt: Date.now() };
    state.fasting = null;
    save(); renderAll(); showToast(`Fast ended: ${hours.toFixed(1)}h ✓`);
  });
  setInterval(() => { if (state.fasting) updateFastText(); }, 1000);
  $('copyYesterday').addEventListener('click', () => {
    const prevKey = stepKey(viewDate, -1);
    const prev = state.days[prevKey];
    if (!prev || !MEALS.some((m) => ((prev.meals || {})[m] || []).length)) { showToast('Nothing logged yesterday to copy.'); return; }
    const target = dayData(viewDate);
    if (MEALS.some((m) => (target.meals[m] || []).length) && !confirm('Copy yesterday on top of what is already logged for this day?')) return;
    for (const m of MEALS) {
      const copies = JSON.parse(JSON.stringify(prev.meals[m] || []));
      copies.forEach((e) => { e.id = uid(); });
      target.meals[m] = (target.meals[m] || []).concat(copies);
    }
    save(); renderAll(); showToast(`Copied ${prevKey} into ${viewDate} ✓`);
  });
  $('activityAdd').addEventListener('click', () => {
    const input = $('activityLabel'); const label = (input.value || '').trim();
    if (!label) { showToast('Type the workout first — e.g. Gym upper body.'); return; }
    dayData(viewDate).activity.push({ id: uid(), label });
    input.value = ''; save(); renderAll(); showToast('Activity logged ✓');
  });
  initRecipeRows();
  const recipeRowsBox = $('recipeRows');
  recipeRowsBox.addEventListener('input', updateRecipePreview);
  recipeRowsBox.addEventListener('click', (e) => {
    const del = e.target.closest('.rdel'); if (!del) return;
    const row = del.closest('.rrow'); if (row) row.remove();
    updateRecipePreview();
  });
  $('recipeAddRow').addEventListener('click', () => { recipeRowsBox.insertAdjacentHTML('beforeend', recipeRowHTML()); updateRecipePreview(); });
  $('recipeServings').addEventListener('input', updateRecipePreview);
  $('recipeForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('recipeName').value.trim();
    const r = recipeTotals();
    if (!name || !r.ings.length) { alert('Give the recipe a name and at least one ingredient with grams.'); return; }
    if (r.missing.length) { alert('Ingredient not found: ' + r.missing.join(', ') + '. Pick from the suggestions.'); return; }
    state.recipes.push({
      name, servings: r.servings,
      ingredients: r.ings.map((x) => ({ name: x.name, grams: x.grams })),
      per100: r.per100, defaultG: r.servingG, source: 'recipe',
    });
    save();
    $('recipeName').value = ''; $('recipeServings').value = 1; initRecipeRows(); updateRecipePreview();
    renderAll(); showToast(`Recipe saved: ${name} ✓`);
  });
  $('weightSave').addEventListener('click', () => {
    const v = parseFloat($('weightInput').value);
    dayData(viewDate).weightKg = Number.isFinite(v) ? v : null;
    save(); renderAll();
  });
  document.querySelectorAll('[data-water]').forEach((b) => b.addEventListener('click', () => {
    const d = dayData(viewDate); d.waterMl = Math.max(0, (d.waterMl || 0) + parseInt(b.dataset.water, 10));
    save(); renderAll();
  }));
  $('presetProtocol').addEventListener('click', () => {
    state.targets = { ...PROTOCOL_TARGETS }; save(); renderAll();
    alert('Protocol preset loaded: 2000 kcal / 148g protein / 220g carbs / 58g fat / 45g fibre.');
  });
  $('calcForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const sex = fd.get('sex'), age = parseFloat(fd.get('age')), h = parseFloat(fd.get('height')), w = parseFloat(fd.get('weight'));
    const act = parseFloat(fd.get('activity')), goal = parseFloat(fd.get('goal'));
    const bmr = 10 * w + 6.25 * h - 5 * age + (sex === 'm' ? 5 : -161);
    const kcalTarget = Math.max(1200, Math.round(bmr * act + goal));
    state.targets.kcal = kcalTarget;
    state.targets.p = Math.round(w * 1.9);
    save(); renderAll();
    $('calcOut').textContent = `BMR ${Math.round(bmr)} × activity ${act} + goal ${goal} = ${kcalTarget} kcal/day. Protein set to 1.9 g/kg (${state.targets.p}g) — adjust carbs/fat in targets below.`;
  });
  $('targetsForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    for (const k of ['kcal', 'p', 'c', 'f', 'fib', 'na', 'k', 'ca', 'fe', 'b12', 'd']) {
      const v = parseFloat(fd.get(k)); if (Number.isFinite(v)) state.targets[k] = v;
    }
    save(); renderAll();
  });
  $('usdaKey').addEventListener('change', (e) => { state.usdaKey = e.target.value.trim(); save(); });
  $('exportJson').addEventListener('click', () => download('fuelhybrid-export.json', JSON.stringify(state, null, 2), 'application/json'));
  $('exportCsv').addEventListener('click', () => {
    const day = dayData(viewDate); const rows = [['date', 'meal', 'food', 'grams', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g']];
    for (const m of MEALS) for (const e of day.meals[m] || []) {
      const a = entryAmounts(e);
      rows.push([viewDate, m, '"' + String(e.name).replace(/"/g, '""') + '"', e.amountG,
        r1(a.kcal), r1(a.p), r1(a.c), r1(a.f), r1(a.fib)]);
    }
    download(`fuelhybrid-${viewDate}.csv`, rows.map((r) => r.join(',')).join('\n'), 'text/csv');
  });
  $('importJson').addEventListener('change', (e) => {
    const file = e.target.files[0]; if (!file) return;
    file.text().then((txt) => {
      try {
        const s = JSON.parse(txt);
        if (!s || typeof s !== 'object' || !s.days) throw new Error('not a FuelHybrid export');
        if (!confirm('Replace all current data with this import? Export first if unsure.')) return;
        state = { targets: { ...DEFAULT_TARGETS, ...(s.targets || {}) }, days: s.days, customFoods: s.customFoods || [], usdaKey: s.usdaKey || '', welcomed: !!s.welcomed, recipes: s.recipes || [], fasting: s.fasting || null, lastFast: s.lastFast || null };
        save(); renderAll(); alert('Import done.');
      } catch (err) { alert('Import failed: ' + err.message); }
    });
  });
  dayData(viewDate);
  renderAll();
  runSearch(false);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}
document.addEventListener('DOMContentLoaded', init);
