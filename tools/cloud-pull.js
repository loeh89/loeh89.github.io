// מושך מהענן (Supabase) את מה שגולשים שלחו באתר הציבורי: node tools/cloud-pull.js [--dry-run]
// דיווחים נכנסים ל־data/reports.json והצעות תזמון ל־data/submissions.json, ואחר כך נמחקים מהענן.
// הטיפול עצמו נעשה כרגיל ב־/admin המקומי. קוד הגישה לענן נמצא ב־data/.cloud-admin-token (לא ב־git).
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DATA = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const DRY = process.argv.includes('--dry-run');
const API = JSON.parse(fs.readFileSync(path.join(ROOT, 'cloud.json'), 'utf8')).api;
const TOKEN = fs.readFileSync(path.join(DATA, '.cloud-admin-token'), 'utf8').trim();
const read = f => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch { return []; } };
const write = (f, v) => { const p = path.join(DATA, f); fs.writeFileSync(p + '.tmp', JSON.stringify(v, null, 2)); fs.renameSync(p + '.tmp', p); };

async function call(route, body) {
  const r = await fetch(API + route, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'x-admin-token': TOKEN }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${route}: ${r.status} ${j.error || ''}`);
  return j;
}

(async () => {
  const { items } = await call('/admin/inbox');
  if (!items.length) return console.log('אין פניות חדשות בענן.');
  const reports = read('reports.json'), subs = read('submissions.json');
  const have = new Set([...reports, ...subs].map(x => x.id));
  let nr = 0, nt = 0;
  for (const it of items) {
    if (have.has(it.id)) continue;
    const d = it.doc, created = it.created;
    if (it.kind === 'report') {
      reports.push({ id: it.id, created, state: 'open', type: d.type, pairId: d.pairId, message: d.message, contact: d.contact, role: d.role, via: 'cloud' }); nr++;
    } else if (it.kind === 'timing') {
      const side = s => ({ yt: s?.yt || '', title: '', artist: '', year: null, seg: s?.seg });
      subs.push({ id: it.id, kind: 'timing', created, state: 'pending', pairId: d.pairId, a: side(d.a), b: side(d.b), dims: [], status: '', summary: '', source: '', nick: '', via: 'cloud' }); nt++;
    }
  }
  console.log(`בענן: ${items.length} פניות. חדשות: ${nr} דיווחים, ${nt} הצעות תזמון.`);
  if (DRY) return console.log('(בדיקה יבשה: שום דבר לא נכתב ולא נמחק)');
  write('reports.json', reports); write('submissions.json', subs);
  const { deleted } = await call('/admin/delete', { ids: items.map(x => x.id) });
  console.log(`נשמר ב־data/ ונמחקו ${deleted} מהענן. לטיפול: http://localhost:4545/admin`);
})().catch(e => { console.error('המשיכה נכשלה:', e.message); process.exit(1); });
