#!/usr/bin/env node
// מכניס מועמדים שהסוכן מצא לתור האישורים (data/submissions.json) — לא לאתר עצמו.
// שימוש:
//   node tools/add-candidates.js <candidates.json> [--dry-run] [--data <dir>]
// כל מועמד נבדק: שדות חובה, סדר שנים, מימדים וסטטוס חוקיים, מקור שנקרא,
// מזהה YouTube שקיים, ניתן להטמעה ושכותרתו מתאימה לשיר, וכפילויות מול
// שירים, זוגות והגשות (ממתינות, מאושרות ונדחות).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const args = process.argv.slice(2);
const dry = args.includes('--dry-run');
const di = args.indexOf('--data');
const DATA = di >= 0 ? path.resolve(args[di + 1]) : path.join(__dirname, '..', 'data');
const file = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--data');
if (!file) { console.error('שימוש: node tools/add-candidates.js <candidates.json> [--dry-run] [--data <dir>]'); process.exit(2); }

const DIMS = ['melody', 'chorus', 'intro', 'beat', 'chords', 'lyrics', 'production', 'sample'];
const STATUS = ['official', 'sample', 'ruled', 'settled', 'media', 'community'];

const read = f => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch { return []; } };
const write = (f, v) => { const p = path.join(DATA, f); fs.writeFileSync(p + '.tmp', JSON.stringify(v, null, 2)); fs.renameSync(p + '.tmp', p); };
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const ytId = u => { const m = String(u || '').match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/) || String(u || '').match(/^([\w-]{11})$/); return m ? m[1] : null; };
const num = v => { const n = Math.round(Number(v) * 10) / 10; return Number.isFinite(n) && n >= 0 && n < 36000 ? n : 0; };
// נרמול לזיהוי כפילויות: אותיות קטנות, בלי ניקוד, סוגריים, ft./feat. ופיסוק
const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[֑-ׇ̀-ͯ]/g, '')
  .replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\b(ft|feat|featuring)\b.*$/, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const key = s => norm(s.title) + '|' + norm(String(s.artist).split(/[,&]|\bx\b|\bו/)[0]);
const tokens = s => norm(s).split(' ').filter(t => t.length >= 2);

async function oembed(id) {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`);
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}

(async () => {
  const cands = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
  if (!Array.isArray(cands)) { console.error('הקובץ חייב להכיל מערך של מועמדים'); process.exit(2); }
  const songs = read('songs.json'), pairs = read('pairs.json'), subs = read('submissions.json');
  const songById = Object.fromEntries(songs.map(s => [s.id, s]));

  // מפתחות זוג קיימים: לפי yt ולפי שם+אמן, בשני הכיוונים
  const pairKeys = new Map();
  const addPair = (x, y, where) => {
    for (const [p, q] of [[x, y], [y, x]]) {
      if (p.yt && q.yt) pairKeys.set('yt:' + p.yt + '|' + q.yt, where);
      pairKeys.set('nm:' + key(p) + '||' + key(q), where);
    }
  };
  for (const p of pairs) if (songById[p.a] && songById[p.b]) addPair(songById[p.a], songById[p.b], 'זוג קיים באתר (' + p.id + ')');
  for (const s of subs) if (s.kind === 'pair') addPair(s.a, s.b, s.state === 'rejected' ? 'הגשה שנדחתה בעבר' : s.state === 'approved' ? 'הגשה שאושרה' : 'הגשה ממתינה');
  const findDup = (a, b) => pairKeys.get('yt:' + a.yt + '|' + b.yt) || pairKeys.get('nm:' + key(a) + '||' + key(b)) || null;

  const out = { added: [], rejected: [] };
  for (const [i, c] of cands.entries()) {
    const label = `#${i + 1} ${c?.b?.title || '?'} ← ${c?.a?.title || '?'}`;
    const errs = [];
    const side = s => ({ yt: ytId(s?.yt), title: clean(s?.title, 120), artist: clean(s?.artist, 120), year: parseInt(s?.year) || null, seg: { start: num(s?.seg?.start), end: num(s?.seg?.end) } });
    const a = side(c.a), b = side(c.b);
    for (const [n, s] of [['a', a], ['b', b]]) {
      if (!s.title || !s.artist || !s.year) errs.push(`${n}: חסרים שם, אמן או שנה`);
      if (!s.yt) errs.push(`${n}: חסר מזהה YouTube תקין`);
      if (s.seg.end <= s.seg.start) errs.push(`${n}: קטע לא תקין (end חייב להיות אחרי start)`);
    }
    if (a.year && b.year && a.year > b.year) errs.push('a חייב להיות השיר המוקדם (שנה נמוכה או שווה ל־b)');
    if (a.yt && a.yt === b.yt) errs.push('אותו סרטון בשני הצדדים');
    const dims = (Array.isArray(c.dims) ? c.dims : []).filter(d => DIMS.includes(d));
    if (!dims.length) errs.push('dims: צריך לפחות מימד אחד מתוך ' + DIMS.join(', '));
    if (!STATUS.includes(c.status)) errs.push('status לא חוקי: ' + c.status);
    if (!['il', 'intl'].includes(c.region)) errs.push('region חייב להיות il או intl');
    const sources = (Array.isArray(c.sources) ? c.sources : []).filter(s => /^https?:\/\/[^\s<>"']+$/i.test(s?.url)).map(s => ({ title: clean(s.title, 200), url: clean(s.url, 400) }));
    if (!sources.length) errs.push('אין מקור: כל זוג חייב לפחות מקור אחד שנקרא בפועל');
    const summary = clean(c.summary, 300);
    if (summary.length < 10) errs.push('summary קצר מדי');
    if (/גנב|העתיק|העתקה|plagiar|stole|ripped/i.test(summary + ' ' + (c.detail || ''))) errs.push('ניסוח לא ניטרלי (גנב/העתיק). תארו מה דומה, לא מי אשם');
    if (!errs.length) {
      // שיר שכבר קיים באתר: משתמשים במזהה הקיים, כדי שלא ייווצר שיר כפול
      for (const s of [a, b]) {
        const ex = songs.find(q => q.yt === s.yt) || songs.find(q => key(q) === key(s));
        if (ex) { s.yt = ex.yt; s.existing = ex.id; }
      }
      const dup = findDup(a, b);
      if (dup) errs.push('כפילות: ' + dup);
    }
    if (!errs.length) {
      for (const [n, s] of [['a', a], ['b', b]]) {
        if (s.existing) continue; // כבר אומת כשנכנס לאתר
        const o = await oembed(s.yt);
        if (!o) { errs.push(`${n}: הסרטון ${s.yt} לא קיים או חסום להטמעה`); continue; }
        const hay = norm(o.title + ' ' + o.author_name);
        const t = tokens(s.title), ar = tokens(s.artist);
        const tOk = t.length ? t.filter(x => hay.includes(x)).length / t.length >= 0.5 : false;
        const aOk = ar.some(x => hay.includes(x));
        if (!tOk || !aOk) errs.push(`${n}: הסרטון ${s.yt} הוא "${o.title}" (${o.author_name}) ולא נראה כמו ${s.title} / ${s.artist}`);
        else s.ytTitle = o.title, s.ytAuthor = o.author_name;
      }
    }
    if (errs.length) { out.rejected.push({ label, errs }); continue; }
    const strip = s => ({ yt: s.yt, title: s.title, artist: s.artist, year: s.year, seg: s.seg });
    const sub = {
      id: crypto.randomUUID(), kind: 'pair', created: new Date().toISOString(), state: 'pending', pairId: '',
      a: strip(a), b: strip(b), dims, status: c.status, region: c.region, summary,
      detail: clean(c.detail, 1200), outcome: clean(c.outcome, 200),
      source: sources[0].url, sources,
      confidence: ['high', 'medium'].includes(c.confidence) ? c.confidence : 'medium',
      evidence: clean(c.evidence, 800), nick: 'סוכן התאמות', agent: true,
    };
    subs.push(sub); addPair(a, b, 'מועמד אחר באותה ריצה');
    out.added.push({ label, id: sub.id, status: sub.status, confidence: sub.confidence });
  }
  if (!dry && out.added.length) write('submissions.json', subs);
  console.log(JSON.stringify({ dryRun: dry, ...out }, null, 2));
})();
