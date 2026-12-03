/* עמוד ניהול: אימות תזמונים, הגשות, פניות ומתגים */
(() => {
const { S, Compare, esc, fmt, STATUS, DIMS, toast } = window.SF;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
let token = sessionStorage.getItem('sf-admin') || '';
let state = null, cmp = null, tab = 'timing', sel = null;
// הגשות: קטעים מכווננים והאזנה, לפי מזהה הגשה (נשמר עד רענון העמוד)
const edits = {}, heard = {};

const call = async (route, body) => {
  const r = await fetch('/api/admin/' + route, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'x-admin-token': token }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'שגיאה');
  return j;
};
async function refresh() {
  state = await call('state');
  S.flags = state.flags; S.songs = Object.fromEntries(state.songs.map(s => [s.id, s]));
  $('#nsubs').textContent = `(${state.submissions.filter(s => s.state === 'pending').length})`;
  $('#nrep').textContent = `(${state.reports.filter(s => s.state === 'open').length})`;
  draw();
}
async function login() {
  token = $('#tok').value.trim() || token;
  try { await refresh(); sessionStorage.setItem('sf-admin', token); $('#login').hidden = true; $('#app').hidden = false; }
  catch (e) { $('#lerr').textContent = e.message; }
}
$('#go').onclick = login; $('#tok').onkeydown = e => e.key === 'Enter' && login();
if (token) { $('#tok').value = token; login(); }
$$('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; $$('[data-tab]').forEach(x => x.setAttribute('aria-pressed', x === b)); draw(); });

const killCmp = () => { if (cmp) { cmp.destroy(); cmp = null; } };
const pairName = p => `${S.songs[p.b]?.title || '?'} / ${S.songs[p.a]?.title || '?'}`;
const nextUnverified = after => {
  const list = state.pairs.filter(p => p.timing !== 'verified');
  if (!list.length) return null;
  const i = state.pairs.findIndex(p => p.id === after);
  return state.pairs.slice(i + 1).find(p => p.timing !== 'verified') || list[0];
};

function draw() {
  killCmp();
  const pane = $('#pane');
  if (tab === 'timing') {
    const done = state.pairs.filter(p => p.timing === 'verified').length, all = state.pairs.length;
    const hidden = state.pairs.filter(p => p.hidden).length;
    pane.innerHTML = `<div class="adm-progress"><div><b>${done}</b> מתוך ${all} זוגות אומתו בהאזנה${hidden ? ` · ${hidden} מוסתרים מהאתר` : ''}</div>
        <div class="dist-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${all}" aria-valuenow="${done}" aria-label="התקדמות האימות"><i style="width:${all ? done / all * 100 : 0}%"></i></div></div>
      <p class="muted">בוחרים זוג, מנגנים כל שיר ומסמנים התחלה וסוף ברגעים הדומים. אחרי השמירה עם "אומת בהאזנה" עוברים אוטומטית לזוג הבא שלא אומת.</p>
      <div class="btn-row" style="margin-bottom:10px">${done < all ? '<button class="btn primary" data-next>לזוג הבא שלא אומת ←</button>' : '<span class="badge t-ok">כל הזוגות אומתו</span>'}</div>
      <div class="pairlist">${state.pairs.map(p => `<button class="chip ${p.timing === 'verified' ? 'v' : ''} ${p.hidden ? 'h' : ''}" data-p="${p.id}" aria-pressed="${p.id === sel}">${p.timing === 'verified' ? '✓ ' : ''}${esc(pairName(p))}${p.hidden ? ' (מוסתר)' : ''}</button>`).join('')}</div>
      <div id="ed"></div>`;
    $$('[data-p]').forEach(b => b.onclick = () => { sel = b.dataset.p; draw(); });
    const nx = $('[data-next]'); if (nx) nx.onclick = () => { sel = nextUnverified(sel)?.id || null; draw(); };
    if (sel) { editor(state.pairs.find(p => p.id === sel)); $('#ed').scrollIntoView({ block: 'nearest' }); }
  }
  if (tab === 'subs') {
    const subs = state.submissions.filter(s => s.state === 'pending');
    pane.innerHTML = subs.length ? `<p class="muted">לפני אישור: פותחים את "האזנה והשוואה", מאזינים לשני הקטעים ומכווננים אותם אם צריך. הקטעים והמימדים שנבחרים כאן הם שיישמרו באתר.</p>` + subs.map(subRow).join('') : '<div class="empty">אין הגשות ממתינות</div>';
    $$('[data-listen]').forEach(b => b.onclick = () => listen(subs.find(s => s.id === b.dataset.listen), b.closest('.row')));
    $$('[data-ok]').forEach(b => b.onclick = async () => {
      const row = b.closest('.row'), s = subs.find(x => x.id === b.dataset.ok);
      const dims = $$('[data-dim]:checked', row).map(c => c.value);
      if (s.kind === 'pair' && !dims.length) return toast('בחרו לפחות מימד דמיון אחד');
      if (!(heard[s.id]?.a >= 3 && heard[s.id]?.b >= 3) && !confirm('עוד לא האזנתם לשני הקטעים בנגן כאן. לאשר בכל זאת?')) return;
      const e = edits[s.id] || {};
      try {
        await call('submission', { id: s.id, action: 'approve', summary: $('[data-sum]', row)?.value, status: $('[data-st]', row)?.value, region: $('[data-rg]', row)?.value, dims, segA: e.a, segB: e.b });
        toast('אושר. הזוג עלה לאתר עם "תזמון מוערך"'); refresh();
      } catch (err) { toast(err.message); }
    });
    $$('[data-no]').forEach(b => b.onclick = async () => {
      if (!confirm('לדחות את ההגשה? זוג שנדחה לא ייכנס שוב לתור דרך הסוכן.')) return;
      await call('submission', { id: b.dataset.no, action: 'reject' }); toast('נדחה'); refresh();
    });
  }
  if (tab === 'reports') {
    const reps = state.reports.filter(r => r.state === 'open');
    pane.innerHTML = reps.length ? `<table><tr><th>סוג</th><th>זוג</th><th>פרטים</th><th>קשר</th><th></th></tr>${reps.map(r => `<tr><td>${esc(r.type)}</td><td>${r.pairId ? `<a href="/pair/${esc(r.pairId)}" target="_blank">${esc(r.pairId)}</a>` : '—'}</td><td>${esc(r.message)}</td><td>${esc(r.contact)}</td>
      <td class="btn-row">${r.pairId ? `<button class="btn" data-hide="${esc(r.pairId)}">הסתרת הזוג</button>` : ''}<button class="btn" data-close="${r.id}">סגירה</button></td></tr>`).join('')}</table>` : '<div class="empty">אין פניות פתוחות</div>';
    $$('[data-hide]').forEach(b => b.onclick = async () => { await call('pair', { id: b.dataset.hide, hidden: true }); toast('הזוג הוסתר. אפשר להחזיר אותו בלשונית "אימות תזמונים"'); refresh(); });
    $$('[data-close]').forEach(b => b.onclick = async () => { await call('report', { id: b.dataset.close }); refresh(); });
  }
  if (tab === 'flags') {
    const names = { abSync: 'A/B מסונכרן (שני נגנים יחד)', crossfade: 'מיקסר (crossfade)', game: 'משחק "מה יצא קודם"', publicScore: 'הצבעה ותוצאות (רק אחרי הצבעה)', submissions: 'הגשות גולשים', showMedia: 'זוגות "הועלה בתקשורת"', showCommunity: 'זוגות "הצעת קהילה"' };
    pane.innerHTML = `<div class="panel"><p class="muted">לפי פסק הדין: לפני עלייה לאוויר שקלו לכבות את המיקסר, הציון, media ו־community, עד בדיקה של עורך דין ושל תנאי YouTube.</p>
      ${Object.entries(names).map(([k, v]) => `<label class="toggles" style="justify-content:flex-start"><label><input type="checkbox" data-f="${k}" ${state.flags[k] ? 'checked' : ''}> ${v}</label></label>`).join('')}</div>`;
    $$('[data-f]').forEach(c => c.onchange = async () => { state.flags = await call('flags', { [c.dataset.f]: c.checked }); toast('נשמר'); });
  }
}

// השירים והקטעים של הגשה, לנגן ההשוואה
function subSongs(s) {
  if (s.kind === 'timing') {
    const p = state.pairs.find(x => x.id === s.pairId);
    return p ? { A: S.songs[p.a], B: S.songs[p.b] } : null;
  }
  const song = x => ({ title: x.title, artist: x.artist || '', year: x.year, yt: x.yt });
  return { A: song(s.a), B: song(s.b) };
}
const segsOf = s => edits[s.id] || { a: { ...s.a.seg }, b: { ...s.b.seg } };
const segText = g => `המוקדם ${fmt(g.a.start)}–${fmt(g.a.end)} · המאוחר ${fmt(g.b.start)}–${fmt(g.b.end)}`;

function subRow(s) {
  const g = segsOf(s);
  const head = s.kind === 'timing'
    ? `<h3>הצעת תזמון: ${esc((p => p ? pairName(p) : s.pairId)(state.pairs.find(x => x.id === s.pairId)))}</h3>`
    : `<h3><span dir="auto">${esc(s.b.title)}</span> מול <span dir="auto">${esc(s.a.title)}</span></h3>`;
  const meta = `<div class="muted">${new Date(s.created).toLocaleString('he-IL')} ${s.nick ? '· ' + esc(s.nick) : ''}</div>`;
  const listenBox = `<div class="btn-row"><button class="btn" data-listen="${s.id}">האזנה והשוואה</button><span class="num muted" data-segtxt>${segText(g)}</span></div><div data-lis></div>`;
  if (s.kind !== 'pair') return `<div class="row">${head}${meta}${listenBox}
      <div class="btn-row"><button class="btn primary" data-ok="${s.id}">אישור</button><button class="btn" data-no="${s.id}">דחייה</button></div></div>`;
  const srcs = s.sources?.length ? 'מקורות: ' + s.sources.map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener nofollow">${esc(x.title || x.url)}</a>`).join(' · ') : 'מקור: ' + (s.source ? `<a href="${esc(s.source)}" target="_blank" rel="noopener nofollow">${esc(s.source)}</a>` : '—');
  return `<div class="row">${head}${meta}
    <div>${srcs}</div>
    ${s.agent ? `<div class="muted">סוכן התאמות · ביטחון: ${s.confidence === 'high' ? 'גבוה' : 'בינוני'}${s.outcome ? ' · ' + esc(s.outcome) : ''}</div>${s.evidence ? `<div class="muted">ראיות: ${esc(s.evidence)}</div>` : ''}${s.detail ? `<details><summary>פירוט</summary><p>${esc(s.detail)}</p></details>` : ''}` : ''}
    ${listenBox}
    <fieldset class="dimset"><legend>מה דומה?</legend><div class="checks">${Object.entries(DIMS).map(([k, v]) => `<label><input type="checkbox" data-dim value="${k}" ${s.dims?.includes(k) ? 'checked' : ''}>${v}</label>`).join('')}</div></fieldset>
    <label class="field">תיאור לפרסום (ערכו לניסוח עניני)<textarea class="input" data-sum>${esc(s.summary)}</textarea></label>
    <div class="btn-row"><select class="input" style="width:auto" data-st aria-label="סטטוס">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === s.status ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
    <select class="input" style="width:auto" data-rg aria-label="אזור"><option value="il">מהארץ</option><option value="intl" ${s.region === 'intl' ? 'selected' : ''}>מהעולם</option></select></div>
    <div class="btn-row"><button class="btn primary" data-ok="${s.id}">אישור</button><button class="btn" data-no="${s.id}">דחייה</button></div></div>`;
}

function listen(s, row) {
  const box = $('[data-lis]', row);
  const open = box.childElementCount > 0;
  killCmp(); $$('[data-lis]').forEach(x => x.innerHTML = '');
  if (open) return;
  const songs = subSongs(s);
  if (!songs?.A || !songs?.B) return toast('הזוג של ההצעה הזו כבר לא קיים');
  const g = edits[s.id] = segsOf(s);
  box.innerHTML = '<div style="margin-top:10px"></div>';
  cmp = new Compare(box.firstChild, { songA: songs.A, songB: songs.B, segA: g.a, segB: g.b, editable: true,
    onChange: x => { g.a = x.a; g.b = x.b; $('[data-segtxt]', row).textContent = segText(g); },
    onListen: h => { heard[s.id] = { a: h.a, b: h.b }; } });
  window.SF.setCurrent(cmp);
}

function editor(p) {
  const ed = $('#ed');
  const segs = { a: { ...p.segA }, b: { ...p.segB } };
  ed.innerHTML = `<h3 style="margin:18px 0 8px" dir="auto">${esc(pairName(p))}</h3><div id="ecmp"></div>
    <div class="panel" style="margin-top:12px;display:grid;gap:10px">
      <div class="num" data-vals></div>
      <div class="btn-row">
        ${['a', 'b'].map(s => ['start', 'end'].map(w => `<label class="field" style="width:120px">${s === 'a' ? 'המוקדם' : 'המאוחר'} ${w === 'start' ? 'התחלה' : 'סוף'} (שנ')<input class="input" type="number" step="0.1" min="0" data-in="${s}.${w}" value="${segs[s][w]}" dir="ltr"></label>`).join('')).join('')}
      </div>
      <label class="toggles" style="justify-content:flex-start"><label><input type="checkbox" data-ver ${p.timing === 'verified' ? 'checked' : ''}> אומת בהאזנה</label></label>
      <label class="toggles" style="justify-content:flex-start"><label><input type="checkbox" data-feat ${p.featured ? 'checked' : ''}> זוג נבחר בעמוד הבית</label></label>
      <label class="toggles" style="justify-content:flex-start"><label><input type="checkbox" data-hid ${p.hidden ? 'checked' : ''}> מוסתר מהאתר</label></label>
      <div class="btn-row"><button class="btn primary" data-save>שמירה</button><a class="btn" href="/pair/${p.id}" target="_blank">לעמוד הזוג ↗</a></div>
    </div>`;
  const show = () => { $('[data-vals]').textContent = `המוקדם ${fmt(segs.a.start)}–${fmt(segs.a.end)} · המאוחר ${fmt(segs.b.start)}–${fmt(segs.b.end)}`; $$('[data-in]').forEach(i => { const [s, w] = i.dataset.in.split('.'); i.value = segs[s][w]; }); };
  cmp = new Compare($('#ecmp'), { songA: S.songs[p.a], songB: S.songs[p.b], segA: segs.a, segB: segs.b, editable: true, onChange: s => { segs.a = s.a; segs.b = s.b; show(); } });
  window.SF.setCurrent(cmp);
  $$('[data-in]').forEach(i => i.onchange = () => { const [s, w] = i.dataset.in.split('.'); segs[s][w] = +i.value; cmp.segs[s][w] = +i.value; cmp.updateRange(s); show(); });
  show();
  $('[data-save]').onclick = async () => {
    if (segs.a.end <= segs.a.start || segs.b.end <= segs.b.start) return toast('הסוף חייב להיות אחרי ההתחלה');
    const verified = $('[data-ver]').checked, featured = $('[data-feat]').checked, hidden = $('[data-hid]').checked;
    try {
      Object.assign(p, await call('timing', { pairId: p.id, segA: segs.a, segB: segs.b, verified }));
      if (featured !== !!p.featured || hidden !== !!p.hidden) Object.assign(p, await call('pair', { id: p.id, featured, hidden }));
    } catch (e) { return toast(e.message); }
    if (verified) { const n = nextUnverified(p.id); sel = n?.id || null; toast(n ? 'נשמר. עוברים לזוג הבא' : 'נשמר. כל הזוגות אומתו'); }
    else toast('נשמר');
    draw();
  };
}
})();
