// בונה גרסה סטטית של האתר ל־GitHub Pages: node tools/build-static.js [תיקיית יעד]
// מריץ את השרת על עותק זמני של הנתונים עם מתגי ההשקה האוצרותית, שומר כל עמוד כקובץ HTML
// (כולל תגיות OG לכל זוג), את הנתונים כ־data.json, ומעתיק את הקבצים הציבוריים. עמוד הניהול לא נכלל.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'dist'));
const SITE = (process.env.SITE_URL || 'https://loeh89.github.io').replace(/\/+$/, '');
const REPO = process.env.GITHUB_REPOSITORY || 'loeh89/loeh89.github.io';
// כתובת השרת בענן לדיווחים ולהצעות תזמון (ריק = פניות דרך GitHub issues)
const API = process.env.SF_API ?? (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'cloud.json'), 'utf8')).api; } catch { return ''; } })();
const PORT = 41000 + Math.floor(Math.random() * 2000);

// מתגי האתר הציבורי: רק official, sample, ruled ו־settled, בלי ציון ציבורי, ובלי מה שדורש שרת
const PUBLIC_FLAGS = { publicScore: false, showMedia: false, showCommunity: false, submissions: false, abSync: false, crossfade: false };

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-build-'));
  for (const f of ['songs.json', 'pairs.json', 'flags.json']) fs.copyFileSync(path.join(ROOT, 'data', f), path.join(tmp, f));
  const flags = { ...JSON.parse(fs.readFileSync(path.join(tmp, 'flags.json'), 'utf8')), ...PUBLIC_FLAGS };
  fs.writeFileSync(path.join(tmp, 'flags.json'), JSON.stringify(flags, null, 2));

  const srv = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, PORT: String(PORT), DATA_DIR: tmp, SITE_URL: SITE }, stdio: 'ignore' });
  const base = `http://127.0.0.1:${PORT}`;
  const get = async u => { const r = await fetch(base + u); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.text(); };
  try {
    for (let i = 0; ; i++) { try { await get('/robots.txt'); break; } catch (e) { if (i > 50) throw e; await new Promise(r => setTimeout(r, 100)); } }

    fs.rmSync(OUT, { recursive: true, force: true });
    fs.mkdirSync(OUT, { recursive: true });
    const put = (rel, body) => { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
    const meta = `<meta name="sf-static" content="1"><meta name="sf-repo" content="${REPO}">${API ? `<meta name="sf-api" content="${API}">` : ''}`;
    const html = s => s.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n' + meta);

    const data = await get('/api/data');
    put('data.json', data);
    const pairs = JSON.parse(data).pairs;

    // GitHub Pages מגיש את /explore מתוך explore.html, ואת /pair/x מתוך pair/x.html
    put('index.html', html(await get('/')));
    put('404.html', html(await get('/')));
    for (const r of ['explore', 'game', 'about', 'legal', 'a11y', 'random']) put(r + '.html', html(await get('/' + r)));
    for (const p of pairs) put(`pair/${p.id}.html`, html(await get('/pair/' + p.id)));
    put('robots.txt', await get('/robots.txt'));
    put('sitemap.xml', await get('/sitemap.xml'));

    for (const f of fs.readdirSync(path.join(ROOT, 'public'))) {
      if (/^admin\./.test(f) || f === 'index.html') continue;
      fs.copyFileSync(path.join(ROOT, 'public', f), path.join(OUT, f));
    }
    put('.nojekyll', '');
    console.log(`נבנה ל־${OUT}: ${pairs.length} זוגות, כתובת ${SITE}`);
  } finally {
    srv.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
main().catch(e => { console.error(e); process.exit(1); });
