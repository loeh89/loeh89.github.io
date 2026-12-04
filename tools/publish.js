// מפרסם את האתר הציבורי: node tools/publish.js
// בונה את הגרסה הסטטית (tools/build-static.js) ודוחף אותה לענף gh-pages, שממנו GitHub Pages מגיש את האתר.
// הענף gh-pages נוצר מחדש בכל פרסום: הוא תוצר בנייה בלבד, וההיסטוריה של הקוד נשארת ב־main.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const git = (args, cwd = ROOT) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim();

const remote = git(['remote', 'get-url', 'origin']);
const owner = (remote.match(/github\.com[:/]([^/]+)\//) || [])[1];
const repo = (remote.match(/github\.com[:/][^/]+\/(.+?)(\.git)?$/) || [])[1];
if (!owner || !repo) throw new Error('לא נמצא מאגר GitHub ב־origin');

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-publish-'));
execFileSync(process.execPath, [path.join(__dirname, 'build-static.js'), out], {
  stdio: 'inherit',
  env: { ...process.env, SITE_URL: process.env.SITE_URL || `https://${owner}.github.io`, GITHUB_REPOSITORY: `${owner}/${repo}` },
});
const src = git(['rev-parse', '--short', 'HEAD']);
git(['init', '-q', '-b', 'gh-pages'], out);
git(['add', '-A'], out);
// אותו שם מחבר כמו בקומיט האחרון ב־main (לא תמיד מוגדר git config)
git(['-c', 'user.name=' + git(['log', '-1', '--format=%an']), '-c', 'user.email=' + git(['log', '-1', '--format=%ae']), 'commit', '-q', '-m', `פרסום מתוך ${src}`], out);
git(['push', '-q', '--force', remote, 'gh-pages'], out);
fs.rmSync(out, { recursive: true, force: true });
console.log(`פורסם: https://${owner}.github.io (מתוך ${src}). העדכון מופיע באתר תוך דקה־שתיים.`);
