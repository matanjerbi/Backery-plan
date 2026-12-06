// Bakery plan – Cloudflare Worker API (D1)
import { SEED_ITEMS } from './seed.js';

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`,
  `CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, name TEXT, created_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    section TEXT NOT NULL,
    title TEXT NOT NULL,
    status TEXT DEFAULT 'todo',
    notes TEXT DEFAULT '',
    contact TEXT DEFAULT '',
    due_date TEXT DEFAULT '',
    cost_planned REAL DEFAULT 0,
    assignee TEXT DEFAULT '',
    data TEXT DEFAULT '{}',
    sort INTEGER DEFAULT 0,
    created_by TEXT, created_at TEXT, updated_by TEXT, updated_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS quotes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id INTEGER NOT NULL,
    vendor TEXT NOT NULL,
    phone TEXT DEFAULT '',
    price REAL DEFAULT 0,
    notes TEXT DEFAULT '',
    chosen INTEGER DEFAULT 0,
    created_by TEXT, created_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id INTEGER,
    description TEXT DEFAULT '',
    amount REAL NOT NULL,
    paid_by TEXT NOT NULL,
    date TEXT,
    created_by TEXT, created_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, who TEXT, text TEXT, at TEXT)`,
];

const DEFAULT_SETTINGS = {
  bakery_name: '',
  budget_total: '120000',
  open_date: '',
  partners: JSON.stringify(['מתן', 'אליעזר']),
  vat: '18',
  split: '50',
};

const ITEM_FIELDS = ['section', 'title', 'status', 'notes', 'contact', 'due_date', 'cost_planned', 'assignee', 'data', 'sort'];
const QUOTE_FIELDS = ['item_id', 'vendor', 'phone', 'price', 'notes', 'chosen'];
const PAYMENT_FIELDS = ['item_id', 'description', 'amount', 'paid_by', 'date'];
const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS);

let schemaReady = false;

const now = () => new Date().toISOString();
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const err = (msg, status = 400) => json({ error: msg }, status);

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomToken() {
  const a = new Uint8Array(24);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function ensureSchema(db) {
  if (schemaReady) return;
  await db.batch(SCHEMA.map((s) => db.prepare(s)));
  schemaReady = true;
}

async function getSetting(db, key) {
  const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first();
  return row ? row.value : null;
}

async function setSetting(db, key, value) {
  await db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, String(value)).run();
}

async function addLog(db, who, text) {
  await db.prepare('INSERT INTO log (who, text, at) VALUES (?, ?, ?)').bind(who, text, now()).run();
}

function pick(body, fields) {
  const out = {};
  for (const f of fields) {
    if (body[f] === undefined) continue;
    let v = body[f];
    if (f === 'data' && typeof v !== 'string') v = JSON.stringify(v || {});
    if (f === 'chosen') v = v ? 1 : 0;
    out[f] = v;
  }
  return out;
}

async function insertRow(db, table, obj) {
  const keys = Object.keys(obj);
  const sql = `INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`;
  const res = await db.prepare(sql).bind(...keys.map((k) => obj[k])).run();
  return res.meta.last_row_id;
}

async function updateRow(db, table, id, obj) {
  const keys = Object.keys(obj);
  if (!keys.length) return;
  const sql = `UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`;
  await db.prepare(sql).bind(...keys.map((k) => obj[k]), id).run();
}

const STATUS_HE = { todo: 'לא התחיל', doing: 'בתהליך', done: 'הושלם' };

async function seed(db, who) {
  const t = now();
  const stmts = SEED_ITEMS.map((it, i) =>
    db
      .prepare('INSERT INTO items (section, title, notes, data, sort, status, created_by, created_at, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(it.section, it.title, it.notes || '', JSON.stringify(it.data || {}), i, 'todo', who, t, who, t)
  );
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    stmts.push(db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').bind(k, v));
  }
  await db.batch(stmts);
}

async function api(request, env, url) {
  const db = env.DB;
  await ensureSchema(db);
  const path = url.pathname.replace(/^\/api/, '');
  const method = request.method;
  const body = method === 'GET' || method === 'DELETE' ? {} : await request.json().catch(() => ({}));

  // ---- public endpoints ----
  if (path === '/status' && method === 'GET') {
    const hash = await getSetting(db, 'code_hash');
    const partners = JSON.parse((await getSetting(db, 'partners')) || DEFAULT_SETTINGS.partners);
    return json({ configured: !!hash, partners });
  }

  if (path === '/setup' && method === 'POST') {
    if (await getSetting(db, 'code_hash')) return err('הקוד כבר הוגדר', 409);
    const code = String(body.code || '').trim();
    const name = String(body.name || '').trim();
    if (code.length < 4) return err('הקוד צריך להיות לפחות 4 תווים');
    const salt = randomToken();
    await setSetting(db, 'code_salt', salt);
    await setSetting(db, 'code_hash', await sha256(salt + code));
    await seed(db, name || 'מערכת');
    const token = randomToken();
    await db.prepare('INSERT INTO sessions (token, name, created_at) VALUES (?, ?, ?)').bind(token, name, now()).run();
    await addLog(db, name, 'פתח את האפליקציה והגדיר קוד כניסה');
    return json({ token, name });
  }

  if (path === '/login' && method === 'POST') {
    const salt = await getSetting(db, 'code_salt');
    const hash = await getSetting(db, 'code_hash');
    if (!hash) return err('עדיין לא הוגדר קוד', 409);
    const code = String(body.code || '').trim();
    const name = String(body.name || '').trim();
    if ((await sha256(salt + code)) !== hash) return err('קוד שגוי', 401);
    if (!name) return err('צריך לבחור שם');
    const token = randomToken();
    await db.prepare('INSERT INTO sessions (token, name, created_at) VALUES (?, ?, ?)').bind(token, name, now()).run();
    return json({ token, name });
  }

  // ---- auth ----
  const auth = request.headers.get('authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '');
  const session = token ? await db.prepare('SELECT name FROM sessions WHERE token = ?').bind(token).first() : null;
  if (!session) return err('צריך להתחבר', 401);
  const who = session.name;

  if (path === '/state' && method === 'GET') {
    const [settingsRows, items, quotes, payments, log] = await db.batch([
      db.prepare("SELECT key, value FROM settings WHERE key NOT IN ('code_hash','code_salt')"),
      db.prepare('SELECT * FROM items ORDER BY sort, id'),
      db.prepare('SELECT * FROM quotes ORDER BY price, id'),
      db.prepare('SELECT * FROM payments ORDER BY date DESC, id DESC'),
      db.prepare('SELECT * FROM log ORDER BY id DESC LIMIT 40'),
    ]);
    const settings = { ...DEFAULT_SETTINGS };
    for (const r of settingsRows.results) settings[r.key] = r.value;
    return json({ me: who, settings, items: items.results, quotes: quotes.results, payments: payments.results, log: log.results });
  }

  if (path === '/settings' && method === 'PUT') {
    const changed = [];
    for (const k of SETTING_KEYS) {
      if (body[k] === undefined) continue;
      await setSetting(db, k, body[k]);
      changed.push(k);
    }
    if (body.bakery_name !== undefined && body.bakery_name) await addLog(db, who, `קבע את שם המאפייה: ${body.bakery_name}`);
    else if (body.open_date) await addLog(db, who, `קבע תאריך פתיחה: ${body.open_date}`);
    else if (body.budget_total) await addLog(db, who, `עדכן תקציב כולל: ₪${Number(body.budget_total).toLocaleString('he-IL')}`);
    return json({ ok: true, changed });
  }

  if (path === '/code' && method === 'PUT') {
    const code = String(body.code || '').trim();
    if (code.length < 4) return err('הקוד צריך להיות לפחות 4 תווים');
    const salt = randomToken();
    await setSetting(db, 'code_salt', salt);
    await setSetting(db, 'code_hash', await sha256(salt + code));
    await db.prepare('DELETE FROM sessions WHERE token != ?').bind(token).run();
    await addLog(db, who, 'החליף את קוד הכניסה');
    return json({ ok: true });
  }

  // ---- items ----
  let m;
  if (path === '/items' && method === 'POST') {
    const obj = pick(body, ITEM_FIELDS);
    if (!obj.section || !obj.title) return err('חסר שם או תחום');
    Object.assign(obj, { created_by: who, created_at: now(), updated_by: who, updated_at: now() });
    const id = await insertRow(db, 'items', obj);
    await addLog(db, who, `הוסיף: ${obj.title}`);
    return json({ id });
  }
  if ((m = path.match(/^\/items\/(\d+)$/))) {
    const id = Number(m[1]);
    const existing = await db.prepare('SELECT * FROM items WHERE id = ?').bind(id).first();
    if (!existing) return err('לא נמצא', 404);
    if (method === 'PUT') {
      const obj = pick(body, ITEM_FIELDS);
      Object.assign(obj, { updated_by: who, updated_at: now() });
      await updateRow(db, 'items', id, obj);
      if (body.status && body.status !== existing.status) await addLog(db, who, `${existing.title} ← ${STATUS_HE[body.status] || body.status}`);
      else if (!body._silent) {
        const changed = ITEM_FIELDS.some((f) => obj[f] !== undefined && String(obj[f]) !== String(existing[f] ?? ''));
        if (changed) await addLog(db, who, `עדכן: ${obj.title || existing.title}`);
      }
      return json({ ok: true });
    }
    if (method === 'DELETE') {
      await db.batch([
        db.prepare('DELETE FROM items WHERE id = ?').bind(id),
        db.prepare('DELETE FROM quotes WHERE item_id = ?').bind(id),
        db.prepare('UPDATE payments SET item_id = NULL WHERE item_id = ?').bind(id),
      ]);
      await addLog(db, who, `מחק: ${existing.title}`);
      return json({ ok: true });
    }
  }

  // ---- quotes ----
  if (path === '/quotes' && method === 'POST') {
    const obj = pick(body, QUOTE_FIELDS);
    if (!obj.item_id || !obj.vendor) return err('חסר שם ספק');
    Object.assign(obj, { created_by: who, created_at: now() });
    const id = await insertRow(db, 'quotes', obj);
    const item = await db.prepare('SELECT title FROM items WHERE id = ?').bind(obj.item_id).first();
    await addLog(db, who, `הוסיף הצעת מחיר מ${obj.vendor} ל${item ? item.title : ''} (₪${Number(obj.price || 0).toLocaleString('he-IL')})`);
    return json({ id });
  }
  if ((m = path.match(/^\/quotes\/(\d+)$/))) {
    const id = Number(m[1]);
    const q = await db.prepare('SELECT * FROM quotes WHERE id = ?').bind(id).first();
    if (!q) return err('לא נמצא', 404);
    if (method === 'PUT') {
      const obj = pick(body, QUOTE_FIELDS);
      delete obj.item_id;
      if (obj.chosen === 1) {
        await db.prepare('UPDATE quotes SET chosen = 0 WHERE item_id = ?').bind(q.item_id).run();
        const item = await db.prepare('SELECT title FROM items WHERE id = ?').bind(q.item_id).first();
        await addLog(db, who, `בחר את ${q.vendor} עבור ${item ? item.title : ''}`);
      }
      await updateRow(db, 'quotes', id, obj);
      return json({ ok: true });
    }
    if (method === 'DELETE') {
      await db.prepare('DELETE FROM quotes WHERE id = ?').bind(id).run();
      await addLog(db, who, `מחק הצעת מחיר של ${q.vendor}`);
      return json({ ok: true });
    }
  }

  // ---- payments ----
  if (path === '/payments' && method === 'POST') {
    const obj = pick(body, PAYMENT_FIELDS);
    if (!obj.amount || !obj.paid_by) return err('חסר סכום או מי שילם');
    if (!obj.date) obj.date = now().slice(0, 10);
    Object.assign(obj, { created_by: who, created_at: now() });
    const id = await insertRow(db, 'payments', obj);
    await addLog(db, who, `רשם תשלום של ₪${Number(obj.amount).toLocaleString('he-IL')} ששילם ${obj.paid_by}${obj.description ? ` (${obj.description})` : ''}`);
    return json({ id });
  }
  if ((m = path.match(/^\/payments\/(\d+)$/)) && method === 'DELETE') {
    const id = Number(m[1]);
    const p = await db.prepare('SELECT * FROM payments WHERE id = ?').bind(id).first();
    if (!p) return err('לא נמצא', 404);
    await db.prepare('DELETE FROM payments WHERE id = ?').bind(id).run();
    await addLog(db, who, `מחק תשלום של ₪${Number(p.amount).toLocaleString('he-IL')}`);
    return json({ ok: true });
  }

  if (path === '/logout' && method === 'POST') {
    await db.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
    return json({ ok: true });
  }

  return err('לא נמצא', 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await api(request, env, url);
      } catch (e) {
        return err('שגיאת שרת: ' + (e && e.message ? e.message : e), 500);
      }
    }
    return env.ASSETS.fetch(request);
  },
};
