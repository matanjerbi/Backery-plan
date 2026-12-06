'use strict';

// ---------- config ----------
const SECTIONS = {
  branding:    { name: 'מיתוג ושיווק', ico: '🎨', quotes: true },
  suppliers:   { name: 'ספקים', ico: '🚚', quotes: true },
  equipment:   { name: 'ציוד ואלקטרוניקה', ico: '⚙️', quotes: true },
  renovation:  { name: 'שיפוץ', ico: '🔨', quotes: true },
  bureaucracy: { name: 'בירוקרטיה ורישוי', ico: '📋', quotes: true },
};
const COST_SECTIONS = Object.keys(SECTIONS);
const STATUS = { todo: 'לא התחיל', doing: 'בתהליך', done: 'הושלם' };
const KASHRUT = ['', 'בד"ץ העדה החרדית', 'לנדא', 'רבנות מהדרין', 'אחר'];

// ---------- state ----------
const S = {
  token: localStorage.getItem('bk_token') || '',
  me: localStorage.getItem('bk_me') || '',
  data: null,
  filter: 'all',
  sheetOpen: false,
  loginName: '',
};

// ---------- utils ----------
const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nis = (n) => '₪' + Math.round(Number(n) || 0).toLocaleString('he-IL');
const num = (v) => { const n = parseFloat(String(v).replace(/[^\d.\-]/g, '')); return isNaN(n) ? 0 : n; };
const parseData = (it) => { try { return JSON.parse(it.data || '{}'); } catch { return {}; } };
const fmtDate = (d) => { if (!d) return ''; const [y, m, dd] = d.slice(0, 10).split('-'); return `${+dd}.${+m}.${y.slice(2)}`; };
function timeAgo(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'עכשיו';
  if (s < 3600) return `לפני ${Math.floor(s / 60)} דק׳`;
  if (s < 86400) return `לפני ${Math.floor(s / 3600)} שע׳`;
  if (s < 86400 * 7) return `לפני ${Math.floor(s / 86400)} ימים`;
  return fmtDate(iso);
}
function toast(msg, undo) {
  const t = $('#toast');
  t.innerHTML = esc(msg) + (undo ? ' <button class="undo">ביטול</button>' : '');
  t.classList.remove('hidden');
  if (undo) t.querySelector('.undo').onclick = () => { t.classList.add('hidden'); undo(); };
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), undo ? 5000 : 2200);
}

async function api(method, path, body) {
  const res = await fetch('/api' + path, {
    method,
    headers: { 'content-type': 'application/json', ...(S.token ? { authorization: 'Bearer ' + S.token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/login') { logoutLocal(); throw new Error(data.error || 'צריך להתחבר'); }
  if (!res.ok) throw new Error(data.error || 'שגיאה');
  return data;
}

function logoutLocal() {
  S.token = ''; S.data = null;
  localStorage.removeItem('bk_token');
  render();
}

async function load() {
  S.data = await api('GET', '/state');
  S.me = S.data.me;
  localStorage.setItem('bk_me', S.me);
}

async function act(fn, okMsg) {
  try {
    await fn();
    await load();
    render();
    if (S.sheetOpen && S.sheetRender) S.sheetRender();
    if (okMsg) toast(okMsg);
  } catch (e) { toast(e.message); }
}

// ---------- derived ----------
const partners = () => { try { return JSON.parse(S.data.settings.partners); } catch { return ['מתן', 'אליעזר']; } };
const itemsOf = (sec) => S.data.items.filter((i) => i.section === sec);
const quotesOf = (id) => S.data.quotes.filter((q) => q.item_id === id);
const paymentsOf = (id) => S.data.payments.filter((p) => p.item_id === id);
function chosenQuote(id) { return S.data.quotes.find((q) => q.item_id === id && q.chosen); }
function plannedCost(it) { const q = chosenQuote(it.id); return q ? Number(q.price) || 0 : Number(it.cost_planned) || 0; }
function paidFor(it) { return paymentsOf(it.id).reduce((a, p) => a + Number(p.amount), 0); }

function progressOf(items) {
  if (!items.length) return 0;
  const score = items.reduce((a, i) => a + (i.status === 'done' ? 1 : i.status === 'doing' ? 0.4 : 0), 0);
  return Math.round((score / items.length) * 100);
}
function menuPriced(it) { const d = parseData(it); return num(d.price) > 0 && num(d.unit_cost) > 0; }
function overall() {
  const tasks = S.data.items.filter((i) => COST_SECTIONS.includes(i.section));
  const menu = itemsOf('menu');
  const total = tasks.length + menu.length + 1; // +1 for the name
  let score = tasks.reduce((a, i) => a + (i.status === 'done' ? 1 : i.status === 'doing' ? 0.4 : 0), 0);
  score += menu.filter(menuPriced).length;
  if (S.data.settings.bakery_name) score += 1;
  return total ? Math.round((score / total) * 100) : 0;
}
function budgetNumbers() {
  const items = S.data.items.filter((i) => COST_SECTIONS.includes(i.section));
  const planned = items.reduce((a, i) => a + plannedCost(i), 0);
  const paid = S.data.payments.reduce((a, p) => a + Number(p.amount), 0);
  const budget = num(S.data.settings.budget_total);
  return { planned, paid, budget };
}
function partnerSplit() {
  const ps = partners();
  const split = num(S.data.settings.split) || 50;
  const paid = {};
  ps.forEach((p) => (paid[p] = 0));
  S.data.payments.forEach((p) => { paid[p.paid_by] = (paid[p.paid_by] || 0) + Number(p.amount); });
  const total = Object.values(paid).reduce((a, b) => a + b, 0);
  const share = { [ps[0]]: total * split / 100, [ps[1]]: total * (100 - split) / 100 };
  const diff = paid[ps[0]] - share[ps[0]]; // >0: ps[0] paid more
  return { ps, paid, total, share, diff, split };
}

// ---------- routing ----------
function route() {
  const h = location.hash.replace(/^#/, '') || '/';
  const parts = h.split('/').filter(Boolean);
  return { name: parts[0] || 'home', arg: parts[1] };
}
window.addEventListener('hashchange', () => { window.scrollTo(0, 0); render(); });

// ---------- render ----------
function render() {
  const app = $('#app');
  const nav = $('#nav');
  if (!S.token) { nav.classList.add('hidden'); renderLogin(app); return; }
  if (!S.data) { nav.classList.add('hidden'); app.innerHTML = '<div class="empty" style="padding-top:40vh">טוען…</div>'; return; }
  nav.classList.remove('hidden');
  const r = route();
  const navKey = r.name === 's' || r.name === 'names' ? 'home' : r.name;
  nav.querySelectorAll('a').forEach((a) => a.classList.toggle('on', a.dataset.r === navKey));
  const views = { home: viewHome, s: viewSection, budget: viewBudget, menu: viewMenu, log: viewLog, settings: viewSettings, names: viewNames };
  (views[r.name] || viewHome)(app, r.arg);
}

// ---------- login ----------
let loginStatus = null;
async function renderLogin(app) {
  if (!loginStatus) {
    app.innerHTML = '<div class="empty" style="padding-top:40vh">טוען…</div>';
    try { loginStatus = await (await fetch('/api/status')).json(); } catch { loginStatus = { configured: true, partners: ['מתן', 'אליעזר'] }; }
  }
  const { configured, partners: ps } = loginStatus;
  if (!S.loginName) S.loginName = S.me || '';
  app.innerHTML = `
    <div class="login">
      <div class="logo">🥐</div>
      <h1>תוכנית המאפייה</h1>
      <p>${configured ? 'מי נכנס?' : 'פעם ראשונה כאן – בחר מי אתה וקבע קוד סודי משותף לשניכם'}</p>
      <div class="who">${ps.map((p) => `<button data-n="${esc(p)}" class="${S.loginName === p ? 'on' : ''}">${esc(p)}</button>`).join('')}</div>
      <label class="field"><span>${configured ? 'קוד סודי' : 'קוד סודי חדש (לפחות 4 תווים)'}</span>
        <input class="in" id="code" type="password" inputmode="text" autocomplete="current-password"></label>
      ${configured ? '' : '<label class="field"><span>שוב את הקוד</span><input class="in" id="code2" type="password"></label>'}
      <button class="btn w" id="go">${configured ? 'כניסה' : 'יאללה, מתחילים'}</button>
    </div>`;
  app.querySelectorAll('.who button').forEach((b) => (b.onclick = () => { S.loginName = b.dataset.n; renderLogin(app); }));
  $('#go').onclick = async () => {
    const code = $('#code').value.trim();
    if (!S.loginName) return toast('בחר מי אתה');
    if (!configured && code !== $('#code2').value.trim()) return toast('הקודים לא זהים');
    try {
      const r = await api('POST', configured ? '/login' : '/setup', { code, name: S.loginName });
      S.token = r.token; S.me = r.name;
      localStorage.setItem('bk_token', r.token); localStorage.setItem('bk_me', r.name);
      loginStatus = null;
      await load(); render();
    } catch (e) { toast(e.message); }
  };
  $('#code').onkeydown = (e) => { if (e.key === 'Enter' && configured) $('#go').click(); };
}

// ---------- home ----------
function ring(pct) {
  const r = 40, c = 2 * Math.PI * r;
  return `<div class="ring"><svg width="92" height="92"><circle cx="46" cy="46" r="${r}" stroke="rgba(255,255,255,.22)" stroke-width="9" fill="none"/>
    <circle cx="46" cy="46" r="${r}" stroke="#F3C969" stroke-width="9" fill="none" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct / 100)}"/></svg>
    <div class="pct"><div>${pct}%<small>מוכנות</small></div></div></div>`;
}

function countdown() {
  const d = S.data.settings.open_date;
  if (!d) return `<a class="count" href="#/settings">📅 עוד לא נקבע תאריך פתיחה</a>`;
  const days = Math.ceil((new Date(d + 'T00:00:00') - new Date()) / 86400000);
  if (days > 0) return `<span class="count">📅 עוד <b>${days}</b> ימים לפתיחה (${fmtDate(d)})</span>`;
  if (days === 0) return `<span class="count">🎉 היום פותחים!</span>`;
  return `<span class="count">🎉 נפתח ב-${fmtDate(d)}</span>`;
}

function itemRow(it, opts = {}) {
  const d = parseData(it);
  const cost = plannedCost(it);
  const qn = quotesOf(it.id).length;
  const sub = [];
  if (opts.showSection && SECTIONS[it.section]) sub.push(`${SECTIONS[it.section].ico} ${SECTIONS[it.section].name}`);
  if (it.assignee) sub.push(`👤 ${esc(it.assignee)}`);
  if (it.due_date) {
    const late = it.status !== 'done' && it.due_date < new Date().toISOString().slice(0, 10);
    sub.push(`<span style="${late ? 'color:var(--red);font-weight:600' : ''}">⏰ ${fmtDate(it.due_date)}</span>`);
  }
  if (qn) sub.push(`${qn} הצעות${chosenQuote(it.id) ? ' · נבחר ' + esc(chosenQuote(it.id).vendor) : ''}`);
  if (it.section === 'suppliers' && d.kashrut) sub.push(`✡️ ${esc(d.kashrut)}`);
  const chip = it.status === 'done' ? '<span class="chip g">הושלם ✓</span>' : it.status === 'doing' ? '<span class="chip y">בתהליך</span>' : '<span class="chip">לא התחיל</span>';
  return `<div class="row ${it.status === 'done' ? 'done' : ''}" data-open="${it.id}">
    <button class="st ${it.status === 'done' ? 'done' : ''}" data-check="${it.id}" aria-label="סימון כבוצע">${it.status === 'done' ? '✓' : ''}</button>
    <div class="main"><div class="ttl">${esc(it.title)}</div><div class="sub">${chip}${sub.length ? sub.join('<span>·</span>') : ''}</div></div>
    ${cost ? `<div class="amt">${nis(cost)}</div>` : ''}
  </div>`;
}

function bindRows(root) {
  root.querySelectorAll('[data-check]').forEach((b) => (b.onclick = (e) => {
    e.stopPropagation();
    const it = S.data.items.find((i) => i.id === +b.dataset.check);
    setStatus(it, it.status === 'done' ? (it._prev || 'todo') : 'done');
  }));
  root.querySelectorAll('[data-open]').forEach((r) => (r.onclick = () => openItem(+r.dataset.open)));
}

function setStatus(it, next) {
  const prev = it.status;
  if (prev === next) return;
  it._prev = prev;
  it.status = next; render();
  const msg = next === 'done' ? `✓ "${it.title}" סומן כהושלם` : `"${it.title}" ← ${STATUS[next]}`;
  act(() => api('PUT', '/items/' + it.id, { status: next }))
    .then(() => toast(msg, () => act(() => api('PUT', '/items/' + it.id, { status: prev }), 'בוטל ↩')));
}

function viewHome(app) {
  const st = S.data.settings;
  const pct = overall();
  const { planned, paid, budget } = budgetNumbers();
  const open = S.data.items.filter((i) => COST_SECTIONS.includes(i.section) && i.status !== 'done');
  const next = open.slice().sort((a, b) => {
    if ((a.status === 'doing') !== (b.status === 'doing')) return a.status === 'doing' ? -1 : 1;
    if (a.due_date && b.due_date) return a.due_date.localeCompare(b.due_date);
    if (a.due_date) return -1; if (b.due_date) return 1;
    return a.sort - b.sort;
  }).slice(0, 5);
  const doneCount = S.data.items.filter((i) => COST_SECTIONS.includes(i.section) && i.status === 'done').length;
  const allCount = S.data.items.filter((i) => COST_SECTIONS.includes(i.section)).length;
  const menu = itemsOf('menu');
  const budgetPct = budget ? Math.min(100, Math.round((planned / budget) * 100)) : 0;

  app.innerHTML = `
    <div class="hero">
      <small>שלום ${esc(S.me)} 👋</small>
      ${st.bakery_name ? `<h1>${esc(st.bakery_name)}</h1>` : `<h1 class="placeholder"><a href="#/names">המאפייה בעמנואל ✏️</a></h1>`}
      ${countdown()}
      <div class="hero-row">
        ${ring(pct)}
        <div class="hero-stats">
          <div>✅ <b>${doneCount}</b> מתוך ${allCount} משימות</div>
          <div>💰 <b>${nis(planned)}</b> מתוכנן מתוך ${nis(budget)}</div>
          <div>💳 <b>${nis(paid)}</b> כבר שולם</div>
        </div>
      </div>
    </div>

    <div class="grid2">
      ${Object.entries(SECTIONS).map(([k, s]) => {
        const its = itemsOf(k); const p = progressOf(its); const d = its.filter((i) => i.status === 'done').length;
        return `<a class="card sec-card" href="#/s/${k}"><div class="ico">${s.ico}</div><div class="t">${s.name}</div>
          <div class="s">${d}/${its.length} הושלמו</div><div class="bar ${p === 100 ? 'green' : ''}"><i style="width:${p}%"></i></div></a>`;
      }).join('')}
      <a class="card sec-card" href="#/menu"><div class="ico">🥐</div><div class="t">תפריט ותמחור</div>
        <div class="s">${menu.filter(menuPriced).length}/${menu.length} מתומחרים</div>
        <div class="bar"><i style="width:${menu.length ? Math.round(menu.filter(menuPriced).length / menu.length * 100) : 0}%"></i></div></a>
    </div>

    <a class="card" href="#/budget" style="display:block;margin-top:10px">
      <div class="between"><b>💰 תקציב</b><span class="link">לפירוט ←</span></div>
      <div class="bar big ${planned > budget && budget ? 'red' : ''}"><i style="width:${budgetPct}%"></i></div>
      <div class="between small muted mt"><span>מתוכנן ${nis(planned)}</span><span>${planned > budget ? 'חריגה של ' + nis(planned - budget) : 'נשאר ' + nis(budget - planned)}</span></div>
    </a>

    <h3>הדברים הבאים</h3>
    <div class="list next" id="next">${next.length ? next.map((i) => itemRow(i, { showSection: true })).join('') : '<div class="empty">הכל הושלם! 🎉</div>'}</div>

    <h3 class="between"><span>פעילות אחרונה</span><a class="link" href="#/log">הכל</a></h3>
    <div class="card">${logList(S.data.log.slice(0, 4))}</div>
    <div style="height:20px"></div>`;
  bindRows(app);
}

// ---------- section ----------
function viewSection(app, sec) {
  const s = SECTIONS[sec];
  if (!s) { location.hash = '#/'; return; }
  const all = itemsOf(sec);
  const f = S.filter;
  const order = { doing: 0, todo: 1, done: 2 };
  const shown = all.filter((i) => (f === 'all' ? true : f === 'done' ? i.status === 'done' : i.status !== 'done'))
    .sort((a, b) => order[a.status] - order[b.status] || a.sort - b.sort || a.id - b.id);
  const cnt = { all: all.length, open: all.filter((i) => i.status !== 'done').length, done: all.filter((i) => i.status === 'done').length };
  const total = all.reduce((a, i) => a + plannedCost(i), 0);
  const p = progressOf(all);
  app.innerHTML = `
    <div class="page-head"><a class="back" href="#/">→</a><h2>${s.ico} ${s.name}</h2></div>
    <div class="card">
      <div class="between"><b>${p}% הושלם</b><span class="muted small">${all.filter((i) => i.status === 'done').length}/${all.length} · ${nis(total)}</span></div>
      <div class="bar big ${p === 100 ? 'green' : ''}"><i style="width:${p}%"></i></div>
    </div>
    ${sec === 'branding' ? `<a class="card" href="#/names" style="display:block;margin-top:10px"><div class="between"><b>✨ שם המאפייה</b><span class="link">${S.data.settings.bakery_name ? esc(S.data.settings.bakery_name) : itemsOf('names').length + ' רעיונות'} ←</span></div></a>` : ''}
    <div class="filters mt">
      ${[['all', 'הכל'], ['open', 'פתוחים'], ['done', 'הושלמו']].map(([k, l]) => `<button data-f="${k}" class="${f === k ? 'on' : ''}">${l} (${cnt[k]})</button>`).join('')}
    </div>
    <div class="hint">☑️ לחיצה על הריבוע מסמנת שהפריט הושלם (לחיצה נוספת מבטלת). לחיצה על השורה פותחת פרטים, ושם אפשר לסמן "בתהליך".</div>
    <div class="list">${shown.length ? shown.map((i) => itemRow(i)).join('') : '<div class="empty">אין כאן כלום</div>'}</div>
    <button class="fab" id="add">+ הוסף</button>
    <div style="height:70px"></div>`;
  app.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => { S.filter = b.dataset.f; render(); }));
  bindRows(app);
  $('#add').onclick = () => openNewItem(sec);
}

// ---------- names ----------
function viewNames(app) {
  const ideas = itemsOf('names');
  const ps = partners();
  const chosen = S.data.settings.bakery_name;
  const votes = (it) => parseData(it).votes || {};
  const sorted = ideas.slice().sort((a, b) => Object.values(votes(b)).filter(Boolean).length - Object.values(votes(a)).filter(Boolean).length);
  app.innerHTML = `
    <div class="page-head"><a class="back" href="#/s/branding">→</a><h2>✨ שם המאפייה</h2></div>
    <div class="card">
      <div class="muted small">השם שנבחר</div>
      <div style="font-size:22px;font-weight:800;margin-top:2px">${chosen ? esc(chosen) : 'עוד לא נבחר'}</div>
    </div>
    <h3>רעיונות לשם</h3>
    <div class="card">
      ${sorted.length ? sorted.map((it) => {
        const v = votes(it);
        return `<div class="name-idea"><div class="nm">${esc(it.title)}${it.created_by ? `<div class="muted small" style="font-weight:400">הציע ${esc(it.created_by)}</div>` : ''}</div>
          ${ps.map((p) => `<button class="vote ${v[p] ? 'on' : ''}" data-vote="${it.id}" data-p="${esc(p)}">${v[p] ? '❤️' : '🤍'} ${esc(p)}</button>`).join('')}
          <button class="btn sm light" data-pick="${esc(it.title)}">בחר</button>
          <button class="muted" data-delname="${it.id}" aria-label="מחק">✕</button></div>`;
      }).join('') : '<div class="empty">עוד אין רעיונות – תוסיפו!</div>'}
    </div>
    <div class="card mt" style="display:flex;gap:8px"><input class="in" id="newname" placeholder="רעיון לשם…"><button class="btn" id="addname">הוסף</button></div>`;
  $('#addname').onclick = () => {
    const t = $('#newname').value.trim(); if (!t) return;
    act(() => api('POST', '/items', { section: 'names', title: t, data: { votes: {} } }), 'נוסף');
  };
  $('#newname').onkeydown = (e) => { if (e.key === 'Enter') $('#addname').click(); };
  app.querySelectorAll('[data-vote]').forEach((b) => (b.onclick = () => {
    if (b.dataset.p !== S.me) return toast(`אפשר להצביע רק בשם שלך (${S.me})`);
    const it = S.data.items.find((i) => i.id === +b.dataset.vote);
    const d = parseData(it); d.votes = d.votes || {}; d.votes[S.me] = !d.votes[S.me];
    act(() => api('PUT', '/items/' + it.id, { data: d, _silent: true }));
  }));
  app.querySelectorAll('[data-pick]').forEach((b) => (b.onclick = () => {
    if (!confirm(`לקבוע את "${b.dataset.pick}" כשם המאפייה?`)) return;
    act(async () => {
      await api('PUT', '/settings', { bakery_name: b.dataset.pick });
      const t = itemsOf('branding').find((i) => i.title.includes('שם'));
      if (t && t.status !== 'done') await api('PUT', '/items/' + t.id, { status: 'done' });
    }, '🎉 נקבע שם!');
  }));
  app.querySelectorAll('[data-delname]').forEach((b) => (b.onclick = () => {
    if (confirm('למחוק את הרעיון?')) act(() => api('DELETE', '/items/' + b.dataset.delname));
  }));
}

// ---------- budget ----------
function viewBudget(app) {
  const { planned, paid, budget } = budgetNumbers();
  const sp = partnerSplit();
  const [a, b] = sp.ps;
  const over = planned > budget;
  let balanceTxt, ok = false;
  if (Math.abs(sp.diff) < 1) { balanceTxt = sp.total ? `⚖️ אתם מאוזנים – כל אחד שילם את החלק שלו` : 'עוד לא נרשמו תשלומים'; ok = true; }
  else if (sp.diff > 0) balanceTxt = `⚖️ ${b} צריך להעביר ל${a} ${nis(sp.diff)} כדי להתאזן`;
  else balanceTxt = `⚖️ ${a} צריך להעביר ל${b} ${nis(-sp.diff)} כדי להתאזן`;

  const bySection = COST_SECTIONS.map((k) => {
    const its = itemsOf(k);
    return { k, planned: its.reduce((x, i) => x + plannedCost(i), 0), paid: its.reduce((x, i) => x + paidFor(i), 0) };
  });
  const general = S.data.payments.filter((p) => !p.item_id).reduce((x, p) => x + Number(p.amount), 0);

  app.innerHTML = `
    <div class="page-head"><h2>💰 תקציב</h2></div>
    <div class="card">
      <div class="between"><span class="muted">תקציב כולל</span><button class="link" id="editBudget">${nis(budget)} ✏️</button></div>
      <div class="bar big ${over ? 'red' : ''}" style="margin-top:12px"><i style="width:${budget ? Math.min(100, planned / budget * 100) : 0}%"></i></div>
      <div class="between small mt"><span>מתוכנן ${nis(planned)}</span><b style="color:${over ? 'var(--red)' : 'var(--green)'}">${over ? 'חריגה ' + nis(planned - budget) : 'נשאר ' + nis(budget - planned)}</b></div>
    </div>
    <div class="stat-row mt">
      <div class="stat"><small>מתוכנן</small><b>${nis(planned)}</b></div>
      <div class="stat"><small>שולם</small><b>${nis(paid)}</b></div>
      <div class="stat"><small>עוד לשלם</small><b>${nis(Math.max(0, planned - paid))}</b></div>
    </div>

    <h3>חלוקה בין השותפים (${sp.split}/${100 - sp.split})</h3>
    <div class="card">
      ${sp.ps.map((p) => `<div class="between" style="padding:6px 0"><b>${esc(p)}</b><span>שילם ${nis(sp.paid[p] || 0)} <span class="muted small">(חלקו ${nis(sp.share[p] || 0)})</span></span></div>`).join('')}
      <div class="balance ${ok ? 'ok' : ''}">${esc(balanceTxt)}</div>
      <div class="muted small mt">כל אחד צריך לשים בסוף בערך ${nis(planned * sp.split / 100)} מתוך התוכנית הנוכחית.</div>
    </div>

    <h3>לפי תחום</h3>
    <div class="list">
      ${bySection.map((x) => `<a class="row" href="#/s/${x.k}"><div class="main"><div class="ttl">${SECTIONS[x.k].ico} ${SECTIONS[x.k].name}</div>
        <div class="sub">שולם ${nis(x.paid)}</div></div><div class="amt">${nis(x.planned)}</div></a>`).join('')}
      ${general ? `<div class="row"><div class="main"><div class="ttl">📦 תשלומים כלליים</div></div><div class="amt">${nis(general)}</div></div>` : ''}
    </div>

    <h3 class="between"><span>תשלומים</span><button class="btn sm" id="addPay">+ תשלום</button></h3>
    <div class="list">
      ${S.data.payments.length ? S.data.payments.map((p) => {
        const it = S.data.items.find((i) => i.id === p.item_id);
        return `<div class="row"><div class="main"><div class="ttl">${esc(p.description || (it ? it.title : 'תשלום'))}</div>
          <div class="sub"><span class="chip ${p.paid_by === a ? 'b' : 'y'}">${esc(p.paid_by)}</span>${fmtDate(p.date)}${it && p.description ? ' · ' + esc(it.title) : ''}</div></div>
          <div class="amt">${nis(p.amount)}</div><button class="muted" data-delpay="${p.id}">✕</button></div>`;
      }).join('') : '<div class="empty">עוד לא נרשמו תשלומים</div>'}
    </div>
    <div style="height:20px"></div>`;
  $('#editBudget').onclick = () => {
    const v = prompt('תקציב כולל (₪)', budget);
    if (v != null && num(v) > 0) act(() => api('PUT', '/settings', { budget_total: num(v) }), 'עודכן');
  };
  $('#addPay').onclick = () => openPayment(null);
  app.querySelectorAll('[data-delpay]').forEach((b) => (b.onclick = () => { if (confirm('למחוק את התשלום?')) act(() => api('DELETE', '/payments/' + b.dataset.delpay), 'נמחק'); }));
}

// ---------- menu ----------
function viewMenu(app) {
  const vat = num(S.data.settings.vat) || 0;
  const items = itemsOf('menu');
  const cats = [...new Set(items.map((i) => parseData(i).category || 'אחר'))];
  const margins = items.filter(menuPriced).map((i) => {
    const d = parseData(i); const net = num(d.price) / (1 + vat / 100); return (net - num(d.unit_cost)) / net;
  });
  const avg = margins.length ? Math.round(margins.reduce((a, b) => a + b, 0) / margins.length * 100) : 0;
  app.innerHTML = `
    <div class="page-head"><h2>🥐 תפריט ותמחור</h2></div>
    <div class="card">
      <div class="between"><span>מוצרים מתומחרים</span><b>${items.filter(menuPriced).length}/${items.length}</b></div>
      <div class="between mt"><span>רווח גולמי ממוצע</span><b style="color:var(--green)">${margins.length ? avg + '%' : '—'}</b></div>
      <div class="muted small mt">המחיר לצרכן כולל מע"מ ${vat}%. הרווח מחושב אחרי מע"מ ולפני שכירות, משכורות והוצאות קבועות.</div>
    </div>
    ${cats.map((c) => `<h3>${esc(c)}</h3><div class="list">${items.filter((i) => (parseData(i).category || 'אחר') === c).map((i) => {
      const d = parseData(i); const price = num(d.price), cost = num(d.unit_cost);
      const net = price / (1 + vat / 100); const profit = net - cost; const m = price ? Math.round(profit / net * 100) : 0;
      return `<div class="row" data-menu="${i.id}"><div class="main"><div class="ttl">${esc(i.title)}</div>
        <div class="sub">${cost ? 'עלות ' + nis(cost) : '<span class="chip y">חסרה עלות</span>'}${price && cost ? ` · רווח ${profit.toFixed(1)}₪ · <b style="color:${m < 50 ? 'var(--red)' : 'var(--green)'}">${m}%</b>` : ''}</div></div>
        <div class="amt">${price ? '₪' + price : '<span class="chip y">חסר מחיר</span>'}</div></div>`;
    }).join('')}</div>`).join('')}
    <button class="fab" id="addMenu">+ מוצר</button>
    <div style="height:70px"></div>`;
  app.querySelectorAll('[data-menu]').forEach((r) => (r.onclick = () => openMenuItem(+r.dataset.menu)));
  $('#addMenu').onclick = () => openMenuItem(null);
}

// ---------- log ----------
function logList(rows) {
  const ps = partners();
  if (!rows.length) return '<div class="empty">אין עדיין פעילות</div>';
  return rows.map((l) => `<div class="log-item"><div class="av ${l.who === ps[0] ? 'p1' : ''}">${esc((l.who || '?').slice(0, 1))}</div>
    <div><b>${esc(l.who)}</b> ${esc(l.text)}<time>${timeAgo(l.at)}</time></div></div>`).join('');
}
function viewLog(app) {
  app.innerHTML = `<div class="page-head"><h2>🕑 פעילות</h2></div><div class="card">${logList(S.data.log)}</div><div style="height:20px"></div>`;
}

// ---------- settings ----------
function viewSettings(app) {
  const st = S.data.settings;
  app.innerHTML = `
    <div class="page-head"><h2>⚙️ הגדרות</h2></div>
    <div class="card">
      <label class="field"><span>שם המאפייה</span><input class="in" id="s_name" value="${esc(st.bakery_name)}" placeholder="עוד לא נבחר"></label>
      <label class="field"><span>תאריך פתיחה מתוכנן</span><input class="in" id="s_date" type="date" value="${esc(st.open_date)}"></label>
      <div class="f2">
        <label class="field"><span>תקציב כולל (₪)</span><input class="in" id="s_budget" inputmode="numeric" value="${esc(st.budget_total)}"></label>
        <label class="field"><span>מע"מ (%)</span><input class="in" id="s_vat" inputmode="decimal" value="${esc(st.vat)}"></label>
      </div>
      <label class="field"><span>החלק של ${esc(partners()[0])} בהשקעה (%)</span><input class="in" id="s_split" inputmode="numeric" value="${esc(st.split)}"></label>
      <button class="btn w" id="saveSettings">שמור</button>
    </div>
    <h3>אפליקציה</h3>
    <div class="card" style="display:grid;gap:10px">
      <div class="muted small">מחובר בתור <b>${esc(S.me)}</b></div>
      <button class="btn light w ${installEvt ? '' : 'hidden'}" id="install">📲 התקן כאפליקציה בטלפון</button>
      <div class="muted small ${installEvt ? 'hidden' : ''}">להתקנה בטלפון: בכרום → תפריט ⋮ → "הוספה למסך הבית". באייפון: שיתוף → "הוסף למסך הבית".</div>
      <button class="btn ghost w" id="changeCode">🔑 החלפת קוד כניסה</button>
      <button class="btn danger w" id="logout">יציאה</button>
    </div>
    <div style="height:20px"></div>`;
  $('#saveSettings').onclick = () => act(() => api('PUT', '/settings', {
    bakery_name: $('#s_name').value.trim(), open_date: $('#s_date').value,
    budget_total: num($('#s_budget').value), vat: num($('#s_vat').value), split: Math.min(100, Math.max(0, num($('#s_split').value))),
  }), 'נשמר ✓');
  $('#install').onclick = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; render(); };
  $('#changeCode').onclick = () => {
    const c = prompt('קוד חדש (לפחות 4 תווים). שימו לב: אליעזר/מתן יצטרכו להתחבר מחדש עם הקוד החדש');
    if (c) act(() => api('PUT', '/code', { code: c }), 'הקוד הוחלף');
  };
  $('#logout').onclick = async () => { try { await api('POST', '/logout'); } catch {} logoutLocal(); };
}

// ---------- sheets ----------
function openSheet(renderFn) {
  S.sheetOpen = true;
  S.sheetRender = renderFn;
  $('#sheet-wrap').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  renderFn();
}
function closeSheet() {
  S.sheetOpen = false; S.sheetRender = null;
  $('#sheet-wrap').classList.add('hidden');
  document.body.style.overflow = '';
}
document.addEventListener('click', (e) => { if (e.target.classList.contains('sheet-bg')) closeSheet(); });

function statusSeg(cur) {
  return `<div class="seg" id="seg">${Object.entries(STATUS).map(([k, l]) => `<button data-s="${k}" class="${cur === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
}

function openNewItem(sec) {
  openSheet(() => {
    $('#sheet').innerHTML = `<div class="grab"></div><h2>${SECTIONS[sec].ico} חדש ב${SECTIONS[sec].name}</h2>
      <label class="field"><span>מה צריך?</span><input class="in" id="n_title" placeholder="למשל: מכונת קרח"></label>
      <button class="btn w" id="n_save">הוסף</button>`;
    setTimeout(() => $('#n_title').focus(), 50);
    const save = async () => {
      const title = $('#n_title').value.trim(); if (!title) return;
      try {
        const r = await api('POST', '/items', { section: sec, title, sort: 9999, data: sec === 'suppliers' ? { kashrut: '', delivers: false } : {} });
        await load(); render(); openItem(r.id);
      } catch (e) { toast(e.message); }
    };
    $('#n_save').onclick = save;
    $('#n_title').onkeydown = (e) => { if (e.key === 'Enter') save(); };
  });
}

function openItem(id) {
  let draft = null;
  openSheet(function draw() {
    const it = S.data.items.find((i) => i.id === id);
    if (!it) return closeSheet();
    if (!draft) draft = { ...it, d: parseData(it) };
    const sec = SECTIONS[it.section] || {};
    const qs = quotesOf(id);
    const minPrice = qs.length ? Math.min(...qs.map((q) => Number(q.price) || Infinity)) : null;
    const chosen = chosenQuote(id);
    const pays = paymentsOf(id);
    const ps = partners();
    $('#sheet').innerHTML = `<div class="grab"></div>
      <div class="muted small">${sec.ico || ''} ${sec.name || ''}</div>
      <input class="in" id="i_title" value="${esc(draft.title)}" style="font-size:19px;font-weight:700;border:0;padding:4px 0 10px;background:transparent">
      <div class="box">
        ${statusSeg(draft.status)}
        <div class="f2 mt">
          <label class="field"><span>אחראי</span><select class="in" id="i_ass">
            ${['', ...ps, 'שנינו'].map((p) => `<option value="${esc(p)}" ${draft.assignee === p ? 'selected' : ''}>${p ? esc(p) : '—'}</option>`).join('')}</select></label>
          <label class="field"><span>עד מתי</span><input class="in" id="i_due" type="date" value="${esc(draft.due_date)}"></label>
        </div>
        ${chosen ? `<div class="field"><span>עלות</span><div><b>${nis(chosen.price)}</b> <span class="muted small">(לפי ההצעה שנבחרה)</span></div></div>`
                 : `<label class="field"><span>עלות משוערת (₪)</span><input class="in" id="i_cost" inputmode="numeric" value="${Number(draft.cost_planned) || ''}" placeholder="0"></label>`}
        <label class="field"><span>איש קשר / טלפון</span><input class="in" id="i_contact" value="${esc(draft.contact)}"></label>
        ${it.section === 'suppliers' ? `
          <div class="f2">
            <label class="field"><span>כשרות</span><select class="in" id="i_kash">${KASHRUT.map((k) => `<option ${draft.d.kashrut === k ? 'selected' : ''} value="${esc(k)}">${k ? esc(k) : 'לא ידוע'}</option>`).join('')}</select></label>
            <label class="field"><span>משלוח לעמנואל</span><select class="in" id="i_del"><option value="">לא ידוע</option><option value="yes" ${draft.d.delivers === 'yes' ? 'selected' : ''}>כן</option><option value="no" ${draft.d.delivers === 'no' ? 'selected' : ''}>לא</option></select></label>
          </div>` : ''}
        <label class="field"><span>הערות</span><textarea class="in" id="i_notes">${esc(draft.notes)}</textarea></label>
        <button class="btn w" id="i_save">שמור</button>
      </div>

      ${sec.quotes ? `<div class="box"><h4>הצעות מחיר ${qs.length > 1 ? `<span class="muted small">(${qs.length}, הפרש ${nis(Math.max(...qs.map((q) => +q.price || 0)) - minPrice)})</span>` : ''}</h4>
        ${qs.map((q) => `<div class="quote ${q.chosen ? 'chosen' : ''}">
          <div class="main"><div class="v">${esc(q.vendor)} ${q.chosen ? '<span class="chip g">נבחר ✓</span>' : ''} ${qs.length > 1 && +q.price === minPrice ? '<span class="best">הזול ביותר</span>' : ''}</div>
          <div class="n">${[q.phone ? `<a href="tel:${esc(q.phone)}" style="color:var(--blue)">${esc(q.phone)}</a>` : '', esc(q.notes)].filter(Boolean).join(' · ')}</div></div>
          <div class="p">${nis(q.price)}</div>
          ${q.chosen ? '' : `<button class="btn sm light" data-choose="${q.id}">בחר</button>`}
          <button class="muted" data-delq="${q.id}">✕</button></div>`).join('') || '<div class="muted small" style="padding-bottom:8px">עוד אין הצעות. הוסיפו כמה כדי להשוות.</div>'}
        <div class="f2 mt"><input class="in" id="q_vendor" placeholder="שם הספק / בעל מקצוע"><input class="in" id="q_price" inputmode="numeric" placeholder="מחיר ₪"></div>
        <div class="f2 mt"><input class="in" id="q_phone" inputmode="tel" placeholder="טלפון"><input class="in" id="q_notes" placeholder="הערה (אחריות, זמן…)"></div>
        <button class="btn light w mt" id="q_add">+ הוסף הצעה</button>
      </div>` : ''}

      <div class="box"><h4>תשלומים ${pays.length ? `<span class="muted small">(שולם ${nis(paidFor(it))})</span>` : ''}</h4>
        ${pays.map((p) => `<div class="between" style="padding:6px 0"><span><span class="chip ${p.paid_by === ps[0] ? 'b' : 'y'}">${esc(p.paid_by)}</span> ${fmtDate(p.date)} ${esc(p.description)}</span><span><b>${nis(p.amount)}</b> <button class="muted" data-delp="${p.id}">✕</button></span></div>`).join('')}
        <button class="btn ghost w mt" id="p_add">+ רשום תשלום</button>
      </div>

      <div class="muted small" style="text-align:center;margin:6px 0 12px">נוסף ע"י ${esc(it.created_by || '')} · עודכן ע"י ${esc(it.updated_by || '')} ${it.updated_at ? timeAgo(it.updated_at) : ''}</div>
      <button class="btn danger w" id="i_del_item">מחק</button>`;

    const sync = () => {
      draft.title = $('#i_title').value; draft.assignee = $('#i_ass').value; draft.due_date = $('#i_due').value;
      if ($('#i_cost')) draft.cost_planned = num($('#i_cost').value);
      draft.contact = $('#i_contact').value; draft.notes = $('#i_notes').value;
      if ($('#i_kash')) { draft.d.kashrut = $('#i_kash').value; draft.d.delivers = $('#i_del').value; }
    };
    $('#seg').querySelectorAll('button').forEach((b) => (b.onclick = () => { sync(); draft.status = b.dataset.s; draw(); }));
    $('#i_save').onclick = () => {
      sync();
      act(async () => {
        await api('PUT', '/items/' + id, { title: draft.title.trim() || it.title, status: draft.status, assignee: draft.assignee, due_date: draft.due_date, cost_planned: draft.cost_planned, contact: draft.contact, notes: draft.notes, data: draft.d });
        closeSheet();
      }, 'נשמר ✓');
    };
    if ($('#q_add')) $('#q_add').onclick = () => {
      sync();
      const vendor = $('#q_vendor').value.trim(); if (!vendor) return toast('חסר שם ספק');
      act(() => api('POST', '/quotes', { item_id: id, vendor, price: num($('#q_price').value), phone: $('#q_phone').value.trim(), notes: $('#q_notes').value.trim() }), 'ההצעה נוספה');
    };
    $('#sheet').querySelectorAll('[data-choose]').forEach((b) => (b.onclick = () => { sync(); act(() => api('PUT', '/quotes/' + b.dataset.choose, { chosen: 1 }), 'נבחר ✓'); }));
    $('#sheet').querySelectorAll('[data-delq]').forEach((b) => (b.onclick = () => { if (confirm('למחוק את ההצעה?')) { sync(); act(() => api('DELETE', '/quotes/' + b.dataset.delq)); } }));
    $('#sheet').querySelectorAll('[data-delp]').forEach((b) => (b.onclick = () => { if (confirm('למחוק את התשלום?')) { sync(); act(() => api('DELETE', '/payments/' + b.dataset.delp)); } }));
    $('#p_add').onclick = () => { sync(); openPayment(id, () => openItem(id)); };
    $('#i_del_item').onclick = () => { if (confirm(`למחוק את "${it.title}"?`)) act(async () => { await api('DELETE', '/items/' + id); closeSheet(); }, 'נמחק'); };
  });
}

function openPayment(itemId, back) {
  const ps = partners();
  let payer = S.me;
  openSheet(function draw() {
    const opts = S.data.items.filter((i) => COST_SECTIONS.includes(i.section));
    const it = itemId ? S.data.items.find((i) => i.id === itemId) : null;
    const suggested = it ? Math.max(0, plannedCost(it) - paidFor(it)) : '';
    $('#sheet').innerHTML = `<div class="grab"></div><h2>💳 רישום תשלום</h2>
      <div class="field"><span>מי שילם?</span><div class="seg" id="payer">${ps.map((p) => `<button data-p="${esc(p)}" class="${payer === p ? 'on' : ''}">${esc(p)}</button>`).join('')}</div></div>
      <div class="f2">
        <label class="field"><span>סכום (₪)</span><input class="in" id="p_amount" inputmode="decimal" value="${suggested || ''}"></label>
        <label class="field"><span>תאריך</span><input class="in" id="p_date" type="date" value="${new Date().toISOString().slice(0, 10)}"></label>
      </div>
      <label class="field"><span>על מה?</span><select class="in" id="p_item"><option value="">תשלום כללי</option>
        ${opts.map((o) => `<option value="${o.id}" ${o.id === itemId ? 'selected' : ''}>${SECTIONS[o.section].ico} ${esc(o.title)}</option>`).join('')}</select></label>
      <label class="field"><span>תיאור (לא חובה)</span><input class="in" id="p_desc" placeholder="למשל: מקדמה"></label>
      <button class="btn w" id="p_save">שמור תשלום</button>`;
    $('#payer').querySelectorAll('button').forEach((b) => (b.onclick = () => { payer = b.dataset.p; $('#payer').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); }));
    $('#p_save').onclick = () => {
      const amount = num($('#p_amount').value); if (!amount) return toast('חסר סכום');
      const item_id = $('#p_item').value ? +$('#p_item').value : null;
      act(async () => {
        await api('POST', '/payments', { amount, paid_by: payer, date: $('#p_date').value, item_id, description: $('#p_desc').value.trim() });
        if (back) back(); else closeSheet();
      }, 'התשלום נרשם ✓');
    };
  });
}

function openMenuItem(id) {
  openSheet(() => {
    const it = id ? S.data.items.find((i) => i.id === id) : null;
    const d = it ? parseData(it) : { category: 'מאפים' };
    const cats = [...new Set(itemsOf('menu').map((i) => parseData(i).category).filter(Boolean))];
    const vat = num(S.data.settings.vat) || 0;
    $('#sheet').innerHTML = `<div class="grab"></div><h2>${it ? 'עריכת מוצר' : 'מוצר חדש'}</h2>
      <label class="field"><span>שם המוצר</span><input class="in" id="m_title" value="${esc(it ? it.title : '')}"></label>
      <label class="field"><span>קטגוריה</span><input class="in" id="m_cat" list="cats" value="${esc(d.category || '')}"><datalist id="cats">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
      <div class="f2">
        <label class="field"><span>עלות ליחידה (₪)</span><input class="in" id="m_cost" inputmode="decimal" value="${num(d.unit_cost) || ''}"></label>
        <label class="field"><span>מחיר לצרכן (₪)</span><input class="in" id="m_price" inputmode="decimal" value="${num(d.price) || ''}"></label>
      </div>
      <div class="box" id="m_calc"></div>
      <label class="field"><span>הערות</span><textarea class="in" id="m_notes">${esc(it ? it.notes : '')}</textarea></label>
      <button class="btn w" id="m_save">שמור</button>
      ${it ? '<button class="btn danger w mt" id="m_del">מחק</button>' : ''}`;
    const calc = () => {
      const c = num($('#m_cost').value), p = num($('#m_price').value);
      if (!c || !p) { $('#m_calc').innerHTML = '<span class="muted small">הכנס עלות ומחיר כדי לראות רווח</span>'; return; }
      const net = p / (1 + vat / 100), profit = net - c, m = Math.round(profit / net * 100);
      const target = (c / 0.3) * (1 + vat / 100);
      $('#m_calc').innerHTML = `<div class="between"><span>מחיר בלי מע"מ</span><b>₪${net.toFixed(2)}</b></div>
        <div class="between"><span>רווח ליחידה</span><b>₪${profit.toFixed(2)}</b></div>
        <div class="between"><span>רווח גולמי</span><b style="color:${m < 50 ? 'var(--red)' : 'var(--green)'}">${m}%</b></div>
        <div class="muted small mt">למחיר שבו העלות היא 30% מהמחיר (בלי מע"מ): ₪${target.toFixed(1)}</div>`;
    };
    $('#m_cost').oninput = calc; $('#m_price').oninput = calc; calc();
    $('#m_save').onclick = () => {
      const title = $('#m_title').value.trim(); if (!title) return toast('חסר שם');
      const data = { ...d, category: $('#m_cat').value.trim() || 'אחר', unit_cost: num($('#m_cost').value), price: num($('#m_price').value) };
      act(async () => {
        if (it) await api('PUT', '/items/' + id, { title, notes: $('#m_notes').value, data });
        else await api('POST', '/items', { section: 'menu', title, notes: $('#m_notes').value, data, sort: 9999 });
        closeSheet();
      }, 'נשמר ✓');
    };
    if ($('#m_del')) $('#m_del').onclick = () => { if (confirm('למחוק את המוצר?')) act(async () => { await api('DELETE', '/items/' + id); closeSheet(); }, 'נמחק'); };
  });
}

// ---------- sync & boot ----------
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; if (route().name === 'settings') render(); });

async function refresh() {
  if (!S.token || S.sheetOpen || document.hidden) return;
  const a = document.activeElement;
  if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return;
  try { const before = JSON.stringify(S.data); await load(); if (JSON.stringify(S.data) !== before) render(); } catch {}
}
setInterval(refresh, 15000);
document.addEventListener('visibilitychange', refresh);

(async function boot() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  render();
  if (S.token) { try { await load(); } catch (e) { toast(e.message); } render(); }
})();
