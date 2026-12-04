// נשמע מוכר: החלק שצריך שרת באתר הציבורי (GitHub Pages).
// מקבל דיווחים והצעות תזמון מגולשים ושומר אותם בטבלה inbox. הכלי tools/cloud-pull.js מושך אותם
// לקובצי data/ במחשב ומוחק אותם מכאן, והטיפול עצמו נשאר ב־/admin המקומי.
// הנתיבים זהים לשרת המקומי (/api/report, /api/submissions), כך שהלקוח רק מחליף את הבסיס.
import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const ADMIN = Deno.env.get('ADMIN_TOKEN') || '';
const SALT = Deno.env.get('RATE_SALT') || '';
const SITE = (Deno.env.get('SITE_URL') || 'https://loeh89.github.io').replace(/\/+$/, '');
const ORIGINS = new Set([SITE, ...(Deno.env.get('EXTRA_ORIGINS') || '').split(',').map(s => s.trim()).filter(Boolean)]);

const cors = (req: Request) => {
  const o = req.headers.get('origin') || '';
  return {
    ...(ORIGINS.has(o) ? { 'Access-Control-Allow-Origin': o } : {}),
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type, x-admin-token',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
};
const json = (req: Request, code: number, body: unknown) =>
  new Response(JSON.stringify(body), { status: code, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...cors(req) } });

const clean = (v: unknown, n: number) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);
const num = (v: unknown) => Math.max(0, Math.round(Number(v) * 10) / 10 || 0);
const ytId = (v: unknown) => { const m = String(v || '').match(/(?:v=|youtu\.be\/|embed\/|shorts\/|^)([\w-]{11})(?:[?&#/]|$)/); return m ? m[1] : ''; };

// הגבלת קצב: טביעה מומלחת של IP + נתיב + יום. ה־IP עצמו לא נשמר, והטביעות נמחקות אחרי יום
async function sha(s: string) { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32); }
async function tooMany(req: Request, route: string, max: number, windowMs: number) {
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'none';
  const key = await sha(`${SALT}|${ip}|${route}|${new Date().toISOString().slice(0, 10)}`);
  const since = new Date(Date.now() - windowMs).toISOString();
  const { count } = await db.from('hits').select('key', { count: 'exact', head: true }).eq('key', key).gte('at', since);
  if ((count || 0) >= max) return true;
  await db.from('hits').insert({ key });
  if (Math.random() < 0.05) await db.from('hits').delete().lt('at', new Date(Date.now() - 864e5).toISOString());
  return false;
}

// הזוגות הקיימים, מתוך האתר הציבורי עצמו (מטמון של 10 דקות)
let pairsCache: { at: number; ids: Set<string> } | null = null;
async function pairExists(id: string) {
  if (!/^[\w-]{1,80}$/.test(id)) return false;
  if (!pairsCache || Date.now() - pairsCache.at > 6e5) {
    try { const d = await (await fetch(SITE + '/data.json')).json(); pairsCache = { at: Date.now(), ids: new Set(d.pairs.map((p: { id: string }) => p.id)) }; }
    catch { return true; } // האתר לא ענה: לא חוסמים, והבדיקה תיעשה ב־/admin
  }
  return pairsCache.ids.has(id);
}

const isAdmin = (req: Request) => {
  const t = req.headers.get('x-admin-token') || '';
  if (!ADMIN || t.length !== ADMIN.length) return false;
  let d = 0; for (let i = 0; i < t.length; i++) d |= t.charCodeAt(i) ^ ADMIN.charCodeAt(i);
  return d === 0;
};

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  const p = new URL(req.url).pathname.replace(/^.*?\/api(?=\/|$)/, '');
  try {
    const body = async () => { try { const t = await req.text(); return t.length > 20000 ? {} : JSON.parse(t || '{}'); } catch { return {}; } };

    if (p === '/health' && req.method === 'GET') return json(req, 200, { ok: true });

    if (p === '/report' && req.method === 'POST') {
      const b = await body();
      const r = { type: clean(b.type, 30), pairId: clean(b.pairId, 80), message: clean(b.message, 2000), contact: clean(b.contact, 200), role: clean(b.role, 40) };
      if (r.message.length < 5) return json(req, 400, { error: 'כתבו כמה מילים על הבקשה' });
      if (await tooMany(req, 'report', 10, 36e5)) return json(req, 429, { error: 'נסו שוב מאוחר יותר' });
      const { error } = await db.from('inbox').insert({ kind: 'report', doc: r });
      if (error) throw error;
      return json(req, 200, { ok: true });
    }

    // באתר הציבורי ההגשות סגורות (השקה אוצרותית), ולכן מתקבלות כאן רק הצעות תזמון לזוג קיים
    if (p === '/submissions' && req.method === 'POST') {
      const b = await body();
      if (b.website) return json(req, 200, { ok: true }); // מלכודת בוטים
      if (b.kind !== 'timing') return json(req, 403, { error: 'ההגשות סגורות כרגע' });
      const seg = (s: { start?: unknown; end?: unknown } | undefined) => ({ start: num(s?.start), end: num(s?.end) });
      const doc = {
        kind: 'timing', pairId: clean(b.pairId, 80),
        a: { yt: ytId(b.a?.yt), seg: seg(b.a?.seg) }, b: { yt: ytId(b.b?.yt), seg: seg(b.b?.seg) },
      };
      const ok = (g: { start: number; end: number }) => g.end > g.start && g.end - g.start <= 120;
      if (!ok(doc.a.seg) || !ok(doc.b.seg)) return json(req, 400, { error: 'התזמון לא תקין' });
      if (!(await pairExists(doc.pairId))) return json(req, 404, { error: 'הזוג לא נמצא' });
      if (await tooMany(req, 'timing', 10, 36e5)) return json(req, 429, { error: 'הגעתם למגבלה של 10 הצעות בשעה. נסו שוב מאוחר יותר' });
      const { error } = await db.from('inbox').insert({ kind: 'timing', doc });
      if (error) throw error;
      return json(req, 200, { ok: true });
    }

    // ניהול: משיכה ומחיקה (משמש את tools/cloud-pull.js)
    if (p.startsWith('/admin/')) {
      if (!isAdmin(req)) return json(req, 401, { error: 'אין הרשאה' });
      if (p === '/admin/inbox' && req.method === 'GET') {
        const { data, error } = await db.from('inbox').select('id, kind, created, doc').order('created').limit(1000);
        if (error) throw error;
        return json(req, 200, { items: data });
      }
      if (p === '/admin/delete' && req.method === 'POST') {
        const ids = ((await body()).ids || []).filter((x: unknown) => typeof x === 'string' && /^[0-9a-f-]{36}$/.test(x)).slice(0, 1000);
        if (ids.length) { const { error } = await db.from('inbox').delete().in('id', ids); if (error) throw error; }
        return json(req, 200, { deleted: ids.length });
      }
    }
    return json(req, 404, { error: 'לא נמצא' });
  } catch (e) {
    console.error(e);
    return json(req, 500, { error: 'שגיאת שרת' });
  }
});
