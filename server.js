// נשמע מוכר — שרת מקומי בלי תלויות
// הרצה: node server.js   →   http://localhost:4545
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const PORT = process.env.PORT || 4545;
const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const DATA = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');

// ---------- אחסון JSON פשוט ----------
const read = (f, def) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch { return def; } };
const BACKUP = path.join(DATA, 'backups'), lastBackup = {};
function backup(f) {
  const src = path.join(DATA, f), now = Date.now();
  if (!fs.existsSync(src) || now - (lastBackup[f] || 0) < 10 * 60 * 1000) return;
  try {
    fs.mkdirSync(BACKUP, { recursive: true });
    const stamp = new Date(now).toISOString().replace(/[:.]/g, '-');
    fs.copyFileSync(src, path.join(BACKUP, `${f.replace(/\.json$/, '')}.${stamp}.json`));
    lastBackup[f] = now;
    const mine = fs.readdirSync(BACKUP).filter(x => x.startsWith(f.replace(/\.json$/, '') + '.')).sort();
    mine.slice(0, Math.max(0, mine.length - 30)).forEach(x => fs.unlinkSync(path.join(BACKUP, x)));
  } catch (e) { console.error('גיבוי נכשל:', e.message); }
}
const write = (f, v) => { const p = path.join(DATA, f); if (f !== 'votes.json') backup(f); fs.writeFileSync(p + '.tmp', JSON.stringify(v, null, 2)); fs.renameSync(p + '.tmp', p); };

const flags = () => read('flags.json', {});
const tokenFile = path.join(DATA, '.admin-token');
if (!fs.existsSync(tokenFile)) fs.writeFileSync(tokenFile, crypto.randomBytes(12).toString('hex'));
const ADMIN_TOKEN = fs.readFileSync(tokenFile, 'utf8').trim();

// ---------- הגבלת קצב בזיכרון בלבד (לא נשמר IP לדיסק) ----------
const hits = new Map();
function limited(req, key, max, windowMs) {
  const ip = req.socket.remoteAddress || '';
  const k = key + '|' + ip, now = Date.now();
  const arr = (hits.get(k) || []).filter(t => now - t < windowMs);
  arr.push(now); hits.set(k, arr);
  return arr.length > max;
}
// בדיקה בלי רישום, ורישום נפרד: כך נספרות רק פעולות שהצליחו (הגשה שנדחתה בבדיקה לא נספרת)
function over(req, key, max, windowMs) {
  const k = key + '|' + (req.socket.remoteAddress || ''), now = Date.now();
  const arr = (hits.get(k) || []).filter(t => now - t < windowMs); hits.set(k, arr);
  return arr.length >= max;
}
function record(req, key) { const k = key + '|' + (req.socket.remoteAddress || ''); hits.set(k, [...(hits.get(k) || []), Date.now()]); }
setInterval(() => hits.clear(), 60 * 60 * 1000).unref();

// ---------- פרטי שיר מתוך YouTube ----------
const JUNK = /[\(\[][^\)\]]*(official|video|audio|lyric|clip|\bhd\b|4k|remaster|visuali[sz]er|prod\.?\s|produced|קליפ|רשמי|מילים|eurovision)[^\)\]]*[\)\]]/gi;
const normName = x => (x || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
function guessMeta(rawTitle, author) {
  const topic = / - Topic$/.test(author || '');
  const channel = (author || '').replace(/ - Topic$/, '').replace(/VEVO$/i, '').replace(/\s*official\s*$/i, '').trim();
  let t = (rawTitle || '').replace(JUNK, ' ').split(/\s+\|\s+/)[0]
    .replace(/\s*[-–—]?\s*(official\s+)?(music\s+)?(video|audio|clip)\s*(clip)?\s*$/i, '').replace(/\s{2,}/g, ' ').trim();
  if (topic) return { title: t, artist: channel };
  const parts = t.split(/\s+[-–—]\s+/).map(x => x.trim()).filter(Boolean)
    .filter(x => !/^(official|music video|lyrics?|eurovision|israel|ישראל|קליפ רשמי)/i.test(x));
  if (parts.length >= 2) {
    // אם החלק השני הוא שם הערוץ, הסדר הפוך ("שיר - אמן")
    if (channel && normName(parts[1]).includes(normName(channel)) && !normName(parts[0]).includes(normName(channel))) return { title: parts[0], artist: parts[1] };
    return { artist: parts[0], title: parts[1] };
  }
  return { title: t, artist: channel };
}
async function guessYear(id, artist, title) {
  let upload = null;
  try {
    const h = await (await fetch('https://www.youtube.com/watch?v=' + id, { headers: { 'Accept-Language': 'en-US,en;q=0.8' }, signal: AbortSignal.timeout(6000) })).text();
    const rel = h.match(/Released on: (\d{4})/); if (rel) return { year: +rel[1], yearSource: 'youtube' };
    const up = h.match(/"(?:publishDate|uploadDate)":"(\d{4})/); if (up) upload = +up[1];
  } catch {}
  try {
    const j = await (await fetch('https://itunes.apple.com/search?entity=song&limit=25&term=' + encodeURIComponent(`${artist} ${title.replace(/\s*[\(\[].*?[\)\]]/g, '').replace(/\s+(ft\.?|feat\.?|featuring)\s.*$/i, '')}`), { signal: AbortSignal.timeout(6000) })).json();
    const nt = normName(title.replace(/\s*[\(\[].*?[\)\]]/g, '').replace(/\s+(ft\.?|feat\.?|featuring)\s.*$/i, ''));
    const ys = (j.results || []).filter(x => { const n = normName(x.trackName); return nt && n && (n.startsWith(nt) || nt.startsWith(n)); })
      .map(x => parseInt(x.releaseDate)).filter(Boolean).sort((a, b) => a - b);
    // השנה המוקדמת ביותר שמופיעה לפחות פעמיים (מסנן תאריכים חריגים), ואם אין, המוקדמת ביותר
    const y = ys.find((v, i) => ys.indexOf(v) !== ys.lastIndexOf(v)) || ys[0];
    if (y && (!upload || y <= upload)) return { year: y, yearSource: 'catalog' };
  } catch {}
  return upload ? { year: upload, yearSource: 'upload' } : { year: null, yearSource: null };
}

// ---------- עזרים ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
// מדיניות תוכן: רק האתר עצמו, נגן YouTube, תמונות ממוזערות של YouTube וגופני Google
const CSP = ["default-src 'self'", "script-src 'self' https://www.youtube.com https://s.ytimg.com", "frame-src https://www.youtube-nocookie.com https://www.youtube.com",
  "img-src 'self' data: https://i.ytimg.com", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src https://fonts.gstatic.com",
  "connect-src 'self'", "frame-ancestors 'self'", "base-uri 'self'", "form-action 'self'", "object-src 'none'"].join('; ');
const SEC = {
  'X-Content-Type-Options': 'nosniff',
  // Referer חייב לעבור ל־YouTube (דרישת Required Minimum Functionality), לכן לא no-referrer
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': CSP,
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
};
const COMPRESSIBLE = /^(text\/|application\/(json|javascript|xml|manifest\+json)|image\/svg)/;
const gzipOK = (req, type) => /\bgzip\b/.test(req?.headers['accept-encoding'] || '') && COMPRESSIBLE.test(type);
const send = (res, code, body, type = 'application/json; charset=utf-8') => {
  let out = typeof body === 'string' ? body : JSON.stringify(body);
  const h = { 'Content-Type': type, 'Cache-Control': 'no-store', ...SEC, Vary: 'Accept-Encoding' };
  if (Buffer.byteLength(out) > 1024 && gzipOK(res.req, type)) { out = zlib.gzipSync(out); h['Content-Encoding'] = 'gzip'; }
  res.writeHead(code, h);
  res.end(out);
};
const body = req => new Promise((ok, bad) => {
  let s = ''; req.on('data', c => { s += c; if (s.length > 20000) { bad(new Error('too big')); req.destroy(); } });
  req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch (e) { bad(e); } });
});
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const ytId = u => { const m = String(u || '').match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/) || String(u || '').match(/^([\w-]{11})$/); return m ? m[1] : null; };
const isAdmin = req => req.headers['x-admin-token'] === ADMIN_TOKEN;
const num = (v, d = 0) => { const n = Math.round(Number(v) * 10) / 10; return Number.isFinite(n) && n >= 0 && n < 36000 ? n : d; };

function publicData() {
  const f = flags();
  const songs = read('songs.json', []);
  let pairs = read('pairs.json', []).filter(p => !p.hidden);
  if (!f.showMedia) pairs = pairs.filter(p => p.status !== 'media');
  if (!f.showCommunity) pairs = pairs.filter(p => p.status !== 'community');
  return { songs, pairs, flags: f };
}

// ---------- עמוד עם תגיות OG לשיתוף ----------
// כתובת הבסיס לקישורים קנוניים ול־sitemap: משתנה סביבה בפריסה, אחרת לפי הבקשה
const baseUrl = req => process.env.SITE_URL || `http://${req.headers.host || 'localhost:' + PORT}`;
function page(res, pairId, req, route) {
  let html = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8');
  let title = 'נשמע מוכר — שירים דומים, תשמעו בעצמכם';
  let desc = 'משווים את הקטע הדומה בשיר מול המקור, בלחיצה אחת. מוזיאון של השפעות במוזיקה.';
  let img = '', ld = null;
  if (pairId) {
    const { songs, pairs } = publicData();
    const p = pairs.find(x => x.id === pairId);
    if (p) {
      const A = songs.find(s => s.id === p.a), B = songs.find(s => s.id === p.b);
      title = `${B.title} מול ${A.title} — נשמע מוכר?`;
      desc = p.summary;
      img = `https://i.ytimg.com/vi/${B.yt}/hqdefault.jpg`;
      // נתונים מובנים למנועי חיפוש: שני השירים כיצירות מוזיקליות
      const rec = s => ({ '@type': 'MusicRecording', name: s.title, byArtist: { '@type': 'MusicGroup', name: s.artist }, ...(s.year ? { datePublished: String(s.year) } : {}), url: `https://www.youtube.com/watch?v=${s.yt}` });
      ld = { '@context': 'https://schema.org', '@type': 'WebPage', name: title, description: desc, about: [rec(A), rec(B)] };
    }
  }
  const canon = baseUrl(req) + (route === '/' ? '/' : route.replace(/\/+$/, ''));
  const og = `<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website"><meta property="og:locale" content="he_IL">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
${img ? `<meta property="og:image" content="${img}"><meta name="twitter:card" content="summary_large_image">` : ''}
<link rel="canonical" href="${esc(canon)}"><meta property="og:url" content="${esc(canon)}">
${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}`;
  html = html.replace(/<!--OG-->[\s\S]*?<!--\/OG-->/, () => og);
  send(res, 200, html, MIME['.html']);
}

const SPA = /^\/(|explore|game|submit|about|legal|a11y|random|pair\/[\w-]+)\/?$/;

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const p = decodeURIComponent(u.pathname);
  try {
    // ----- API ציבורי -----
    if (p === '/api/data' && req.method === 'GET') {
      const d = publicData();
      const votes = read('votes.json', {});
      if (!d.flags.publicScore) return send(res, 200, d);
      // הציון נשלח רק לזוגות שהמבקר כבר הצביע עליהם (הלקוח מבקש עם ?voted=)
      const voted = new Set((u.searchParams.get('voted') || '').split(',').filter(Boolean));
      d.scores = {};
      for (const id of voted) if (votes[id]) d.scores[id] = { counts: votes[id].counts, total: votes[id].total };
      return send(res, 200, d);
    }

    if (p.startsWith('/api/vote/') && req.method === 'POST') {
      if (limited(req, 'vote', 60, 10 * 60 * 1000)) return send(res, 429, { error: 'יותר מדי הצבעות, נסו שוב מאוחר יותר' });
      const id = p.split('/')[3];
      const b = await body(req);
      const score = Math.round(Number(b.score));
      const voter = clean(b.voter, 64);
      if (!(score >= 1 && score <= 5) || voter.length < 16) return send(res, 400, { error: 'הצבעה לא תקינה' });
      if (!b.listened) return send(res, 400, { error: 'כדי להצביע צריך להאזין לשני הקטעים' });
      if (!read('pairs.json', []).some(x => x.id === id)) return send(res, 404, { error: 'לא נמצא' });
      const votes = read('votes.json', {});
      const v = votes[id] || (votes[id] = { counts: [0, 0, 0, 0, 0], total: 0, voters: [] });
      const h = crypto.createHash('sha256').update(id + voter).digest('hex').slice(0, 16);
      if (v.voters.includes(h)) return send(res, 200, { counts: v.counts, total: v.total, already: true });
      v.voters.push(h); v.counts[score - 1]++; v.total++;
      write('votes.json', votes);
      return send(res, 200, { counts: v.counts, total: v.total });
    }

    if (p === '/api/oembed' && req.method === 'GET') {
      if (limited(req, 'oembed', 60, 60 * 1000)) return send(res, 429, { error: 'נסו שוב בעוד דקה' });
      const id = ytId(u.searchParams.get('url'));
      if (!id) return send(res, 400, { error: 'זה לא נראה כמו קישור YouTube' });
      const r = await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`);
      if (!r.ok) return send(res, 404, { error: 'הסרטון לא נמצא או שלא ניתן להטמיע אותו' });
      const j = await r.json();
      const meta = guessMeta(j.title, j.author_name);
      Object.assign(meta, await guessYear(id, meta.artist, meta.title));
      return send(res, 200, { id, title: j.title, author: j.author_name, thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, meta });
    }

    if (p === '/api/submissions' && req.method === 'POST') {
      if (!flags().submissions) return send(res, 403, { error: 'ההגשות סגורות כרגע' });
      if (over(req, 'sub', 10, 60 * 60 * 1000)) return send(res, 429, { error: 'הגעתם למגבלה של 10 הגשות בשעה. נסו שוב מאוחר יותר' });
      const b = await body(req);
      if (b.website) return send(res, 200, { ok: true }); // מלכודת בוטים
      const kind = b.kind === 'timing' ? 'timing' : 'pair';
      const seg = s => ({ start: num(s?.start), end: num(s?.end) });
      const sub = {
        id: crypto.randomUUID(), kind, created: new Date().toISOString(), state: 'pending',
        pairId: clean(b.pairId, 80),
        a: { yt: ytId(b.a?.yt), title: clean(b.a?.title, 120), artist: clean(b.a?.artist, 120), year: parseInt(b.a?.year) || null, seg: seg(b.a?.seg) },
        b: { yt: ytId(b.b?.yt), title: clean(b.b?.title, 120), artist: clean(b.b?.artist, 120), year: parseInt(b.b?.year) || null, seg: seg(b.b?.seg) },
        dims: (Array.isArray(b.dims) ? b.dims : []).map(d => clean(d, 20)).slice(0, 8),
        status: clean(b.status, 20), summary: clean(b.summary, 300), source: clean(b.source, 400), nick: clean(b.nick, 40),
      };
      if (sub.source && !/^https?:\/\/[^\s<>"']+$/i.test(sub.source)) return send(res, 400, { error: 'קישור המקור חייב להתחיל ב־http:// או https://' });
      if (kind === 'pair' && (!sub.a.yt || !sub.b.yt || sub.a.yt === sub.b.yt)) return send(res, 400, { error: 'צריך שני קישורי YouTube שונים' });
      if (kind === 'pair' && sub.summary.length < 10) return send(res, 400, { error: 'כתבו משפט קצר על מה שדומה' });
      if (kind === 'pair' && !b.agree) return send(res, 400, { error: 'יש לאשר את תנאי השימוש' });
      if (/https?:\/\/(?!\S*(youtube|youtu\.be))/i.test(sub.summary)) return send(res, 400, { error: 'בלי קישורים בתיאור; יש שדה נפרד למקור' });
      // כפילות
      const pairs = read('pairs.json', []), songs = read('songs.json', []);
      const yt2id = Object.fromEntries(songs.map(s => [s.yt, s.id]));
      if (kind === 'pair') {
        const ia = yt2id[sub.a.yt], ib = yt2id[sub.b.yt];
        const dup = ia && ib && pairs.find(x => (x.a === ia && x.b === ib) || (x.a === ib && x.b === ia));
        if (dup) return send(res, 409, { error: 'הזוג הזה כבר קיים באתר', pairId: dup.id });
      }
      const subs = read('submissions.json', []); subs.push(sub); write('submissions.json', subs);
      record(req, 'sub');
      return send(res, 200, { ok: true });
    }

    if (p === '/api/report' && req.method === 'POST') {
      if (limited(req, 'report', 10, 60 * 60 * 1000)) return send(res, 429, { error: 'נסו שוב מאוחר יותר' });
      const b = await body(req);
      const r = { id: crypto.randomUUID(), created: new Date().toISOString(), state: 'open', type: clean(b.type, 30), pairId: clean(b.pairId, 80), message: clean(b.message, 2000), contact: clean(b.contact, 200), role: clean(b.role, 40) };
      if (r.message.length < 5) return send(res, 400, { error: 'כתבו כמה מילים על הבקשה' });
      const reps = read('reports.json', []); reps.push(r); write('reports.json', reps);
      return send(res, 200, { ok: true });
    }

    // ----- API ניהול -----
    if (p.startsWith('/api/admin/')) {
      if (!isAdmin(req)) return send(res, 401, { error: 'אין הרשאה' });
      const route = p.slice('/api/admin/'.length);
      if (route === 'state' && req.method === 'GET')
        return send(res, 200, { submissions: read('submissions.json', []), reports: read('reports.json', []), pairs: read('pairs.json', []), songs: read('songs.json', []), flags: flags() });
      const b = await body(req);
      if (route === 'flags') { write('flags.json', { ...flags(), ...b }); return send(res, 200, flags()); }
      if (route === 'timing') {
        const pairs = read('pairs.json', []); const x = pairs.find(q => q.id === b.pairId);
        if (!x) return send(res, 404, { error: 'זוג לא נמצא' });
        x.segA = { start: num(b.segA.start), end: num(b.segA.end) }; x.segB = { start: num(b.segB.start), end: num(b.segB.end) };
        x.timing = b.verified ? 'verified' : 'estimated';
        write('pairs.json', pairs); return send(res, 200, x);
      }
      if (route === 'pair') { // עדכון שדות זוג (הסתרה, טקסט, תגובת יוצר)
        const pairs = read('pairs.json', []); const x = pairs.find(q => q.id === b.id);
        if (!x) return send(res, 404, { error: 'זוג לא נמצא' });
        const ST = ['official', 'sample', 'ruled', 'settled', 'media', 'community'];
        const DM = ['melody', 'chorus', 'intro', 'beat', 'chords', 'lyrics', 'production', 'sample'];
        for (const k of ['hidden', 'featured']) if (k in b) x[k] = !!b[k];
        for (const [k, n] of [['summary', 300], ['detail', 2000], ['outcome', 200], ['creatorNote', 1000]]) if (k in b) x[k] = clean(b[k], n);
        if ('status' in b && ST.includes(b.status)) x.status = b.status;
        if ('region' in b && ['il', 'intl'].includes(b.region)) x.region = b.region;
        if (Array.isArray(b.dims)) { const d = b.dims.filter(v => DM.includes(v)); if (d.length) x.dims = d; }
        if (Array.isArray(b.sources)) {
          const bad = b.sources.find(q => !/^https?:\/\/[^\s<>"']+$/i.test(q?.url || ''));
          if (bad) return send(res, 400, { error: 'כל מקור צריך קישור שמתחיל ב־http:// או https://' });
          x.sources = b.sources.slice(0, 10).map(q => ({ title: clean(q.title, 160) || clean(q.url, 160), url: clean(q.url, 400) }));
        }
        if (x.summary.length < 10) return send(res, 400, { error: 'התיאור הקצר צריך להיות לפחות משפט אחד' });
        write('pairs.json', pairs); return send(res, 200, x);
      }
      if (route === 'song') { // תיקון שם, אמן או שנה של שיר
        const songs = read('songs.json', []); const x = songs.find(q => q.id === b.id);
        if (!x) return send(res, 404, { error: 'שיר לא נמצא' });
        if ('title' in b && clean(b.title, 120)) x.title = clean(b.title, 120);
        if ('artist' in b) x.artist = clean(b.artist, 120);
        if ('year' in b) { const y = parseInt(b.year); x.year = y >= 1900 && y <= 2100 ? y : null; }
        write('songs.json', songs); return send(res, 200, x);
      }
      if (route === 'submission') {
        const subs = read('submissions.json', []); const s = subs.find(q => q.id === b.id);
        if (!s) return send(res, 404, { error: 'לא נמצא' });
        s.state = b.action === 'approve' ? 'approved' : 'rejected';
        if (b.action === 'approve' && s.kind === 'pair') {
          const songs = read('songs.json', []), pairs = read('pairs.json', []);
          const ensure = side => {
            let song = songs.find(q => q.yt === side.yt);
            if (!song) { song = { id: 'u-' + side.yt, title: b.edit?.[side === s.a ? 'aTitle' : 'bTitle'] || side.title, artist: side.artist || '', year: side.year, yt: side.yt }; songs.push(song); }
            return song.id;
          };
          const a = ensure(s.a), bb = ensure(s.b);
          // המנהל יכול לכוונן את הקטעים ואת המימדים בזמן ההאזנה לפני האישור
          const segOK = g => g && Number.isFinite(+g.start) && Number.isFinite(+g.end) && +g.start >= 0 && +g.end > +g.start;
          if (segOK(b.segA)) s.a.seg = { start: num(b.segA.start), end: num(b.segA.end) };
          if (segOK(b.segB)) s.b.seg = { start: num(b.segB.start), end: num(b.segB.end) };
          const DIMS = ['melody', 'chorus', 'intro', 'beat', 'chords', 'lyrics', 'production', 'sample'];
          if (Array.isArray(b.dims)) { const d = b.dims.filter(x => DIMS.includes(x)); if (d.length) s.dims = d; }
          const allowed = ['official', 'sample', 'ruled', 'settled', 'media', 'community'];
          const region = b.region || s.region;
          pairs.push({ id: (s.agent ? 'm-' : 'c-') + s.id.slice(0, 8), a, b: bb, region: region === 'il' ? 'il' : 'intl', status: allowed.includes(b.status) ? b.status : 'community',
            dims: s.dims, summary: b.summary || s.summary, detail: b.detail || s.detail || '', outcome: s.outcome || '',
            sources: Array.isArray(s.sources) && s.sources.length ? s.sources : s.source ? [{ title: 'מקור שצורף בהגשה', url: s.source }] : [],
            segA: s.a.seg, segB: s.b.seg, timing: 'estimated', by: s.agent ? null : s.nick || null });
          write('songs.json', songs); write('pairs.json', pairs);
        }
        if (b.action === 'approve' && s.kind === 'timing') {
          const pairs = read('pairs.json', []); const x = pairs.find(q => q.id === s.pairId);
          const segOK = g => g && Number.isFinite(+g.start) && Number.isFinite(+g.end) && +g.start >= 0 && +g.end > +g.start;
          if (segOK(b.segA)) s.a.seg = { start: num(b.segA.start), end: num(b.segA.end) };
          if (segOK(b.segB)) s.b.seg = { start: num(b.segB.start), end: num(b.segB.end) };
          if (x) { x.segA = s.a.seg; x.segB = s.b.seg; x.timing = 'estimated'; write('pairs.json', pairs); }
        }
        write('submissions.json', subs); return send(res, 200, { ok: true });
      }
      if (route === 'report') {
        const reps = read('reports.json', []); const r = reps.find(q => q.id === b.id);
        if (r) { r.state = 'closed'; write('reports.json', reps); }
        return send(res, 200, { ok: true });
      }
      return send(res, 404, { error: 'לא נמצא' });
    }

    // ----- דפים -----
    if (p === '/admin') return send(res, 200, fs.readFileSync(path.join(PUB, 'admin.html'), 'utf8'), MIME['.html']);
    if (p === '/robots.txt') return send(res, 200, `User-agent: *\nDisallow: /admin\nDisallow: /api/\nSitemap: ${baseUrl(req)}/sitemap.xml\n`, 'text/plain; charset=utf-8');
    if (p === '/sitemap.xml') {
      const base = baseUrl(req), urls = ['/', '/explore', '/game', '/about', ...publicData().pairs.map(x => '/pair/' + x.id)];
      return send(res, 200, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${esc(base + u)}</loc></url>`).join('\n')}\n</urlset>\n`, 'application/xml; charset=utf-8');
    }
    if (SPA.test(p)) return page(res, (p.match(/^\/pair\/([\w-]+)/) || [])[1], req, p);

    // ----- קבצים סטטיים -----
    const f = path.normalize(path.join(PUB, p));
    if (!f.startsWith(PUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return send(res, 404, 'לא נמצא', 'text/plain; charset=utf-8');
    const stt = fs.statSync(f), type = MIME[path.extname(f)] || 'application/octet-stream';
    const etag = `"${stt.size.toString(36)}-${Math.floor(stt.mtimeMs).toString(36)}"`;
    const h = { 'Content-Type': type, 'Cache-Control': 'no-cache', ETag: etag, Vary: 'Accept-Encoding', ...SEC };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, h); return res.end(); }
    if (gzipOK(req, type) && stt.size > 1024) { h['Content-Encoding'] = 'gzip'; res.writeHead(200, h); return fs.createReadStream(f).pipe(zlib.createGzip()).pipe(res); }
    res.writeHead(200, h);
    fs.createReadStream(f).pipe(res);
  } catch (e) {
    console.error(e);
    send(res, 500, { error: 'שגיאת שרת' });
  }
}).listen(PORT, () => {
  console.log(`\n  נשמע מוכר רץ על http://localhost:${PORT}`);
  console.log(`  ניהול: http://localhost:${PORT}/admin   (קוד גישה בקובץ data/.admin-token)`);
  console.log(`  כניסה לניהול בלי קוד: http://localhost:${PORT}/admin#t=${ADMIN_TOKEN}\n`);
});
