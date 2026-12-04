/* נשמע מוכר — צד לקוח (וניל JS) */
(() => {
'use strict';

// ---------- עזרים ----------
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = t => { t = Math.max(0, Math.round(t || 0)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
const store = {
  get(k, d) { try { const v = localStorage.getItem('sf-' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('sf-' + k, JSON.stringify(v)); } catch {} },
};
const live = msg => { const el = $('#live'); if (!el) return; el.textContent = ''; setTimeout(() => el.textContent = msg, 30); };
const toast = msg => { const t = $('#toast'); if (!t) return; t.textContent = msg; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2600); };
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const ICON = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 16a3 3 0 0 0-2.4 1.2l-6.7-3.4a3 3 0 0 0 0-1.6l6.7-3.4A3 3 0 1 0 15 7l-6.7 3.4a3 3 0 1 0 0 3.2L15 17a3 3 0 1 0 3-1z"/></svg>',
  warn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 1 21h22zm1 15h-2v-2h2zm0-4h-2V9h2z"/></svg>',
  dice: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm2.5 3A1.5 1.5 0 1 0 9 7.5 1.5 1.5 0 0 0 7.5 6zm9 0A1.5 1.5 0 1 0 18 7.5 1.5 1.5 0 0 0 16.5 6zM12 10.5a1.5 1.5 0 1 0 1.5 1.5 1.5 1.5 0 0 0-1.5-1.5zm-4.5 4.5A1.5 1.5 0 1 0 9 16.5 1.5 1.5 0 0 0 7.5 15zm9 0a1.5 1.5 0 1 0 1.5 1.5 1.5 1.5 0 0 0-1.5-1.5z"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>',
};

const STATUS = {
  official: { label: 'עיבוד מוצהר', info: 'גרסה או עיבוד שנעשו במוצהר על בסיס השיר המקורי.' },
  sample: { label: 'דגימה (סמפל)', info: 'קטע מההקלטה המקורית שולב בשיר החדש.' },
  ruled: { label: 'הוכרע בבית משפט', info: 'בית משפט דן בדמיון ונתן הכרעה. ההכרעה מפורטת למטה, ולעתים נקבע שאין הפרה.' },
  settled: { label: 'הוסדר / נוסף קרדיט', info: 'הצדדים הגיעו להסדר או שנוסף קרדיט. הסדר אינו בהכרח הודאה בהעתקה.' },
  media: { label: 'הועלה בתקשורת', info: 'הדמיון הוזכר בכתבה או בפרסום, ראו מקור. אין זו קביעה שלנו.' },
  community: { label: 'הצעת קהילה', info: 'זוג שהציעו גולשים ואושר לפרסום אחרי בדיקה. אין זו קביעה שלנו.' },
};
// עמודות דקורטיביות לציר הזמן (לא נתוני שמע אמיתיים — רק מראה של אקולייזר)
// ציר התקדמות בתוך הקטע: פסים אחידים. לא גל קול, כי האתר לא מנתח את האודיו.
const BARS = Array.from({ length: 36 }, () => '<i style="--h:60%"></i>').join('');
// תוויות ניטרליות: "מקור" רק כשהקשר מוצהר (עיבוד/דגימה); אחרת לפי סדר כרונולוגי
const pairLabels = p => p.status === 'official' ? ['המקור', 'הגרסה'] : p.status === 'sample' ? ['המקור', 'השיר שדוגם'] : ['המוקדם', 'המאוחר'];
const DIMS = { melody: 'מנגינה', chorus: 'פזמון', intro: 'פתיחה', beat: 'ביט / קצב', chords: 'אקורדים', lyrics: 'מילים', production: 'הפקה / סאונד', sample: 'דגימה' };

// ---------- נתונים ----------
const S = { data: null, songs: {}, flags: {} };
const voted = () => store.get('voted', {});
async function api(path, opts = {}) {
  const r = await fetch(API && path.startsWith('/api/') ? API + path.slice(4) : path, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'שגיאה'), { status: r.status, body: j });
  return j;
}
// גרסה סטטית (GitHub Pages): אין שרת, הנתונים בקובץ, ופניות נפתחות כ־issue במאגר
const STATIC = !!document.querySelector('meta[name="sf-static"]');
const REPO = document.querySelector('meta[name="sf-repo"]')?.content || '';
// באתר הסטטי, דיווחים והצעות תזמון נשלחים לשרת בענן (Supabase). אם הוא לא זמין, חוזרים ל־issue ב־GitHub
const API = document.querySelector('meta[name="sf-api"]')?.content || '';
const VIA_ISSUE = STATIC && !API;
const down = e => !e.status || e.status >= 500;
const issueUrl = (title, bodyText) => `https://github.com/${REPO}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(bodyText)}`;
const openIssue = (title, bodyText) => window.open(issueUrl(title, bodyText), '_blank', 'noopener');
// אחרי שליחה שנכשלה כבר אין לחיצה של המשתמש, ודפדפנים חוסמים חלון חדש. לכן מציגים קישור ללחיצה
const issueLink = (title, bodyText) => `<p class="okmsg">השרת לא זמין כרגע. <a href="${esc(issueUrl(title, bodyText))}" target="_blank" rel="noopener">פתחו את הפנייה ב־GitHub</a> (נדרש חשבון GitHub, והפנייה ציבורית).</p>`;
const STATIC_NOTE = '<p class="hint" style="margin:0">הפנייה תיפתח בחלון חדש כ־issue ציבורי ב־GitHub (נדרש חשבון GitHub). אל תכתבו בה פרטים אישיים.</p>';
async function load() {
  const ids = Object.keys(voted()).join(',');
  S.data = STATIC ? await api('/data.json') : await api('/api/data?voted=' + encodeURIComponent(ids));
  S.songs = Object.fromEntries(S.data.songs.map(s => [s.id, s]));
  S.flags = S.data.flags || {};
  $$('[data-flag]').forEach(el => el.hidden = !S.flags[el.dataset.flag]);
}
const voterId = () => { let v = store.get('voter'); if (!v) { v = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now(); store.set('voter', v); } return v; };

// ---------- YouTube ----------
let ytReady;
function loadYT() {
  if (ytReady) return ytReady;
  ytReady = new Promise(res => {
    if (window.YT && YT.Player) return res();
    window.onYouTubeIframeAPIReady = () => res();
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s);
  });
  return ytReady;
}
const consented = () => store.get('consent', false);

// ================================================================
//  Compare — נגן ההשוואה
// ================================================================
class Compare {
  constructor(root, cfg) {
    this.root = root;
    this.cfg = Object.assign({ neutral: false, editable: false, onListen: null, onChange: null, swap: false }, cfg);
    this.segs = { a: { ...cfg.segA }, b: { ...cfg.segB } };
    this.songs = { a: cfg.songA, b: cfg.songB };
    this.mode = 'ab'; this.active = 'a'; this.playing = false; this.loop = false; this.mix = 0.5;
    this.dual = !!S.flags.abSync && !isIOS;
    this.players = {}; this.ready = { a: false, b: false }; this.failed = { a: false, b: false };
    this.heard = { a: 0, b: 0 }; this.hold = { a: false, b: false };
    // פרסומות של YouTube: בזמן פרסומת השעון של הנגן סופר את הפרסומת, ולכן מקפיאים את שעון הקטע
    this.durs = {}; this.ad = { a: false, b: false }; this.lastT = {}; this.adRun = {};
    this.render();
    if (consented()) this.mount();
  }
  label(side) {
    if (this.cfg.neutral) return side === 'a' ? 'שיר 1' : 'שיר 2';
    const L = this.cfg.labels || ['המוקדם', 'המאוחר'];
    return side === 'a' ? L[0] : L[1];
  }
  render() {
    const deck = side => {
      const s = this.songs[side], seg = this.segs[side];
      const title = this.cfg.neutral ? `<b>${this.label(side)}</b><small>הקשיבו ונחשו</small>` : `<b dir="auto">${esc(s.title)}</b><small dir="auto">${esc(s.artist)}</small>`;
      return `<section class="deck d${side}" data-side="${side}" aria-label="${this.label(side)}">
        <div class="deck-head"><span class="deck-label">${this.label(side)}</span><div class="deck-title">${title}</div>${this.cfg.neutral ? '' : `<span class="deck-year">${s.year || ''}</span>`}</div>
        <div class="frame">
          <div class="yt" id="yt-${this.uid}-${side}"></div>
          <div class="adnote" data-ad="${side}" hidden>פרסומת של YouTube. הקטע הדומה יתחיל מיד אחריה.</div>
          ${consented() ? '' : `<div class="consent" style="background-image:url(https://i.ytimg.com/vi/${s.yt}/hqdefault.jpg)"></div>`}
          <button class="cue" data-cue="${side}" type="button">
            <span class="cue-btn" aria-hidden="true">${ICON.play}</span>
            <span class="cue-txt"><b data-cuetxt>השמיעו את הקטע הדומה</b><small class="num" dir="ltr" data-cuerange="${side}">${fmt(seg.start)}–${fmt(seg.end)}</small></span>
          </button>
          ${consented() ? '' : `<p class="consent-note">בלחיצה ייטען נגן YouTube (<bdi dir="ltr">youtube-nocookie</bdi>), שעשוי לשמור עוגיות. <a href="/legal#privacy" data-link>פרטים</a></p>`}
        </div>
        <div class="tl" role="slider" tabindex="0" aria-label="מיקום בתוך הקטע הדומה, ${this.label(side)}" aria-valuemin="0" aria-valuemax="${Math.round(seg.end - seg.start)}" aria-valuenow="0" data-tl="${side}"><div class="bars" aria-hidden="true">${BARS}</div></div>
        <div class="songmap" data-map="${side}" hidden title="מיקום הקטע הדומה בתוך השיר כולו"><i></i><b></b></div>
        <div class="tl-meta"><span class="num" dir="ltr" data-cur="${side}">${fmt(seg.start)}</span><span>הקטע הדומה: <span class="num" dir="ltr" data-range="${side}">${fmt(seg.start)}–${fmt(seg.end)}</span></span></div>
        ${this.cfg.editable ? `<div class="deck-actions"><button class="btn ghost" data-mark="${side}:start">סמנו התחלה כאן</button><button class="btn ghost" data-mark="${side}:end">סמנו סוף כאן</button></div>` : ''}
      </section>`;
    };
    this.uid = Math.random().toString(36).slice(2, 8);
    const order = this.cfg.swap ? ['b', 'a'] : ['a', 'b'];
    const mixOK = this.dual && S.flags.crossfade;
    this.root.innerHTML = `<div class="compare${this.cfg.neutral ? ' neutral' : ''}">
      ${this.cfg.editable ? '' : `<p class="cmp-hint">${ICON.play}<span>לחצו על אחד הקליפים כדי לשמוע את <b>הקטע הדומה</b>. תוך כדי נגינה אפשר לעבור לשיר השני, והוא ימשיך מאותה נקודה.</span></p>`}
      <div class="decks">${deck(order[0])}${deck(order[1])}</div>
      <div class="console">
        <div class="modes" role="group" aria-label="מצב השוואה">
          <button data-mode="ab" aria-pressed="true">החלפה A/B</button>
          <button data-mode="seq" aria-pressed="false">ברצף</button>
          ${mixOK ? '<button data-mode="mix" aria-pressed="false">מיקסר</button>' : ''}
        </div>
        <div class="switch">
          <button class="bigplay" data-play>${ICON.play}<span>השמעה</span></button>
          <div class="ab" role="group" aria-label="מה שומעים עכשיו" data-abgroup>
            <button class="xa" data-to="a" aria-pressed="true">${this.label('a')}</button>
            <button class="xb" data-to="b" aria-pressed="false">${this.label('b')}</button>
          </div>
        </div>
        <div class="mixer" data-mixer hidden>
          <span class="la">${this.label('a')}</span>
          <input type="range" min="0" max="100" value="50" aria-label="איזון בין ${this.label('a')} ל${this.label('b')}">
          <span class="lb">${this.label('b')}</span>
        </div>
        <div class="toggles"><label><input type="checkbox" data-loop> לולאה על הקטע</label></div>
        <p class="kbd"><span class="kbd-keys">מקלדת: <kbd>רווח</kbd> נגינה/עצירה · <kbd>X</kbd> החלפה · <kbd>1</kbd>/<kbd>2</kbd> בחירה · <kbd>L</kbd> לולאה${this.dual ? '' : '<br>'}</span>${this.dual ? '' : 'בכל החלפה השיר הנוכחי נעצר והשני מתחיל מאותה נקודה בקטע.'}</p>
      </div>
    </div>`;
    this.wire();
    this.markDecks();
  }
  wire() {
    const r = this.root;
    this._onConsent = () => { $$('.consent, .consent-note', r).forEach(c => c.remove()); this.mount(); };
    window.addEventListener('sf-consent', this._onConsent);
    $('[data-play]', r).onclick = () => this.playing ? this.pause() : this.play();
    $$('[data-to]', r).forEach(b => b.onclick = () => this.switchTo(b.dataset.to, true));
    $$('[data-mode]', r).forEach(b => b.onclick = () => this.setMode(b.dataset.mode));
    $$('[data-cue]', r).forEach(b => b.onclick = () => this.cueClick(b.dataset.cue));
    $('[data-loop]', r).onchange = e => { this.loop = e.target.checked; live(this.loop ? 'לולאה פעילה' : 'לולאה כבויה'); };
    const rng = $('[data-mixer] input', r); if (rng) rng.oninput = e => { this.mix = e.target.value / 100; this.applyVolumes(); };
    $$('[data-mark]', r).forEach(b => b.onclick = () => {
      const [side, which] = b.dataset.mark.split(':'); const p = this.players[side];
      if (!p || !this.ready[side]) return toast('קודם טענו את הנגן');
      const t = Math.round(p.getCurrentTime() * 10) / 10;
      const seg = this.segs[side];
      if (which === 'start') { seg.start = t; if (seg.end <= t) seg.end = t + 15; } else { if (t <= seg.start) return toast('הסוף חייב להיות אחרי ההתחלה'); seg.end = t; }
      this.updateRange(side); this.cfg.onChange && this.cfg.onChange(this.segs);
      toast(`${which === 'start' ? 'התחלה' : 'סוף'}: ${fmt(t)}`);
    });
    $$('[data-tl]', r).forEach(tl => {
      const side = tl.dataset.tl;
      const seekFrac = f => { const seg = this.segs[side]; const off = f * (seg.end - seg.start); this.seekBoth(off, side); };
      tl.onpointerdown = e => { const b = tl.getBoundingClientRect(); let f = (e.clientX - b.left) / b.width; if (getComputedStyle(tl).direction === 'rtl') f = 1 - f; seekFrac(Math.min(1, Math.max(0, f))); };
      tl.onkeydown = e => {
        if (!['ArrowLeft', 'ArrowRight', 'Home'].includes(e.key)) return; e.preventDefault();
        const off = this.offset(side) + (e.key === 'ArrowLeft' ? 2 : e.key === 'ArrowRight' ? -2 : -9999);
        this.seekBoth(Math.max(0, off), side);
      };
    });
  }
  updateRange(side) { const s = this.segs[side]; $$(`[data-range="${side}"], [data-cuerange="${side}"]`, this.root).forEach(el => el.textContent = `${fmt(s.start)}–${fmt(s.end)}`); this.drawMap(side); this.markDecks(); }
  // לחיצה על קליפ: אם השיר השני מתנגן, עוברים לזה מאותה נקודה; אחרת משמיעים את הקטע הדומה של השיר הזה
  cueClick(side) {
    if (this.playing && this.mode !== 'mix' && this.active !== side) return this.switchTo(side, true);
    if (this.mode !== 'ab') this.setModeQuiet('ab');
    this.active = side;
    $$('[data-to]', this.root).forEach(b => b.setAttribute('aria-pressed', b.dataset.to === side));
    this.play();
  }
  drawMap(side) {
    const m = $(`[data-map="${side}"]`, this.root), P = this.players[side];
    if (!this.durs[side] && P && this.ready[side] && P.getDuration) { const d0 = P.getDuration(); if (d0) this.durs[side] = d0; }
    const d = this.durs[side] || 0;
    if (!m || !d) return;
    const seg = this.segs[side], pct = x => Math.max(0, Math.min(100, x / d * 100));
    const seg_el = $('i', m); seg_el.style.insetInlineStart = pct(seg.start) + '%'; seg_el.style.width = Math.max(1.5, pct(seg.end) - pct(seg.start)) + '%';
    m.dataset.dur = d; m.hidden = false;
    m.setAttribute('aria-label', `הקטע הדומה: ${fmt(seg.start)} עד ${fmt(seg.end)} מתוך ${fmt(d)}`);
  }
  async mount() {
    if (this.mounted) return; this.mounted = true;
    await loadYT();
    for (const side of ['a', 'b']) {
      const s = this.songs[side];
      this.players[side] = new YT.Player(`yt-${this.uid}-${side}`, {
        host: 'https://www.youtube-nocookie.com', videoId: s.yt,
        playerVars: { start: Math.floor(this.segs[side].start), playsinline: 1, rel: 0, modestbranding: 1, enablejsapi: 1, origin: location.origin },
        events: {
          onReady: () => {
            // עטיפה: seekTo מסמן "להחזיק עצור" (כי seekTo על נגן שלא התחיל מפעיל אותו), playVideo מבטל את הסימון
            const P = this.players[side], s0 = P.seekTo.bind(P), p0 = P.playVideo.bind(P);
            P.seekTo = (t, a) => { this.hold[side] = true; s0(t, a); };
            P.playVideo = () => { this.hold[side] = false; p0(); };
            this.ready[side] = true;
            this.drawMap(side);
          },
          onError: e => this.fail(side, e.data),
        },
      });
    }
    this.tick = setInterval(() => this.loopTick(), 150);
  }
  fail(side, code) {
    this.failed[side] = true; this.markDecks();
    const fr = $(`.d${side} .frame`, this.root); if (!fr) return;
    const msg = code === 101 || code === 150 || code === 153 ? 'בעל הזכויות לא מאפשר להטמיע את הסרטון הזה.' : 'הסרטון לא זמין כרגע.';
    fr.insertAdjacentHTML('beforeend', `<div class="unavailable"><div>${msg}<br><a href="https://www.youtube.com/watch?v=${this.songs[side].yt}&t=${Math.floor(this.segs[side].start)}s" target="_blank" rel="noopener">לצפייה ב־YouTube ↗</a></div></div>`);
  }
  async whenReady() {
    if (!consented()) { store.set('consent', true); window.dispatchEvent(new Event('sf-consent')); }
    await this.mount();
    for (let i = 0; i < 60 && !(this.ready.a || this.failed.a) || !(this.ready.b || this.failed.b); i++) { await new Promise(r => setTimeout(r, 100)); if (i > 58) break; }
  }
  offset(side) { const p = this.players[side]; if (!p || !this.ready[side] || this.ad[side]) return 0; return Math.max(0, p.getCurrentTime() - this.segs[side].start); }
  // זיהוי פרסומת: משך שונה מהשיר, או שעון שמתקדם בזמן שהנגן מדווח "לא התחיל"
  inAd(side) {
    const p = this.players[side]; if (!p || !this.ready[side] || !p.getPlayerState) return false;
    const st = p.getPlayerState(), t = p.getCurrentTime(), d = p.getDuration ? p.getDuration() : 0, known = this.durs[side];
    const moving = this.lastT[side] !== undefined && Math.abs(t - this.lastT[side]) > 0.01;
    this.lastT[side] = t;
    if (known && d > 0 && Math.abs(d - known) > 2) { this.adRun[side] = 3; return true; }
    // ריכוך: קפיצה בודדת של השעון (למשל seekTo לפני הנגינה) אינה פרסומת. נכנסים אחרי 2 טיקים, יוצאים אחרי 3
    const raw = st === -1 && moving;
    this.adRun[side] = raw ? Math.min(3, (this.adRun[side] || 0) + 1) : Math.max(0, (this.adRun[side] || 0) - 1);
    return this.ad[side] ? this.adRun[side] > 0 : this.adRun[side] >= 2;
  }
  setAd(side, on) {
    if (this.ad[side] === on) return;
    this.ad[side] = on;
    const n = $(`[data-ad="${side}"]`, this.root); if (n) n.hidden = !on;
    if (on) { live(`פרסומת של YouTube ב${this.label(side)}. הקטע יתחיל אחריה.`); return; }
    // הפרסומת נגמרה: חוזרים לתחילת הקטע (או לנקודה של השיר השני, כששניהם מתנגנים יחד)
    const p = this.players[side], other = side === 'a' ? 'b' : 'a';
    const off = this.dual && !this.solo && !this.ad[other] ? Math.min(this.offset(other), this.len(side) - 0.2) : 0;
    this.cmdAt = Date.now();
    const audible = this.playing && (this.mode === 'mix' || (this.dual && !this.solo) || side === this.active);
    p.seekTo(this.segs[side].start + off, true);
    if (audible) { p.playVideo(); if ((this.dual && !this.solo) || this.mode === 'mix') this.applyVolumes(); } else p.pauseVideo();
  }
  len(side) { const s = this.segs[side]; return Math.max(1, s.end - s.start); }
  seekBoth(off, from) {
    this.cmdAt = Date.now();
    for (const side of ['a', 'b']) {
      const p = this.players[side]; if (!p || !this.ready[side]) continue;
      const o = side === from ? off : Math.min(off, this.len(side) - 0.2);
      p.seekTo(this.segs[side].start + o, true);
    }
  }
  applyVolumes() {
    const { a, b } = this.players;
    if (!a || !b) return;
    if (this.mode === 'mix') {
      a.unMute(); b.unMute();
      a.setVolume(Math.round(100 * Math.min(1, 2 * (1 - this.mix))));
      b.setVolume(Math.round(100 * Math.min(1, 2 * this.mix)));
    } else {
      a.setVolume(100); b.setVolume(100);
      if (this.active === 'a') { a.unMute(); b.mute(); } else { b.unMute(); a.mute(); }
    }
  }
  setModeQuiet(m) {
    this.mode = m;
    this.root.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === m));
    this.root.querySelector('[data-mixer]').hidden = m !== 'mix';
    this.root.querySelector('[data-abgroup]').hidden = m === 'mix';
  }
  setMode(m) {
    this.mode = m;
    $$('[data-mode]', this.root).forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === m));
    $('[data-mixer]', this.root).hidden = m !== 'mix';
    $('[data-abgroup]', this.root).hidden = m === 'mix';
    if (this.playing) this.play();
    live({ ab: 'מצב החלפה', seq: `מצב ברצף: קודם ${this.label('a')} ואז ${this.label('b')}`, mix: 'מצב מיקסר' }[m]);
  }
  async play(fromSolo) {
    await this.whenReady();
    const { a, b } = this.players; if (!a || !b) return;
    if (this.failed.a && this.failed.b) return toast('שני הסרטונים לא זמינים כרגע');
    const oth = this.active === 'a' ? 'b' : 'a';
    if (this.failed[this.active]) { this.active = oth; fromSolo = true; }
    else if (this.failed[oth]) fromSolo = true;
    this.solo = !!fromSolo || !this.dual;
    this.cmdAt = Date.now();
    this.playing = true; this.setPlayBtn();
    if (this.mode === 'seq' && !fromSolo) {
      this.active = 'a'; this.seqStage = 'a';
      b.mute(); b.pauseVideo(); b.seekTo(this.segs.b.start, true);
      a.seekTo(this.segs.a.start, true); a.unMute(); a.playVideo();
    } else if (this.dual && !fromSolo || this.mode === 'mix') {
      const off = this.offset(this.active) >= this.len(this.active) - 0.3 ? 0 : this.offset(this.active);
      this.seekBoth(off, this.active);
      this.applyVolumes(); a.playVideo(); b.playVideo();
    } else {
      const other = this.active === 'a' ? 'b' : 'a';
      this.players[other].pauseVideo();
      const p = this.players[this.active]; const off = this.offset(this.active);
      if (off >= this.len(this.active) - 0.3 || off === 0) p.seekTo(this.segs[this.active].start, true);
      p.unMute(); p.setVolume(100); p.playVideo();
    }
    this.started = true;
    this.markDecks();
    live(`מתנגן: ${this.mode === 'mix' ? 'שני השירים יחד' : this.label(this.active)}`);
    const tok = this.playTok = (this.playTok || 0) + 1, side = this.active;
    setTimeout(() => {
      if (tok !== this.playTok || !this.playing || this.active !== side) return;
      const P = this.players[side], st = P && P.getPlayerState ? P.getPlayerState() : 1;
      // לא עוצרים ולא מסתירים: לפעמים YouTube מציג פרסומת לפני הקליפ, ואז המצב נראה כמו חסימה
      if (st === 1 || st === 3 || P.getCurrentTime() > 0.5) return;
      toast('אם ההשמעה לא התחילה, לחצו על ▶ בתוך הסרטון.');
    }, 4000);
  }
  pause() {
    this.playing = false; this.setPlayBtn();
    Object.values(this.players).forEach(p => p && p.pauseVideo && p.pauseVideo());
    this.markDecks(); live('עצרנו');
  }
  async switchTo(side, announce) {
    if (this.mode === 'mix') this.setMode('ab');
    if (this.mode === 'seq') this.setMode('ab');
    if (this.failed[side]) { toast('הסרטון הזה לא זמין'); return; }
    const prev = this.active; this.active = side; this.cmdAt = Date.now();
    $$('[data-to]', this.root).forEach(b => b.setAttribute('aria-pressed', b.dataset.to === side));
    if (!this.playing) { this.markDecks(); if (announce) live(`נבחר: ${this.label(side)}`); return; }
    if (this.dual && !this.solo) {
      // שני הנגנים מתנגנים: מסנכרנים את הנקודה היחסית ומחליפים השתקה
      const off = Math.min(this.offset(prev), this.len(side) - 0.2);
      const p = this.players[side];
      if (Math.abs(this.offset(side) - off) > 0.25) p.seekTo(this.segs[side].start + off, true);
      this.applyVolumes();
    } else {
      // החלפה קופצת: אותה נקודה יחסית בשיר השני
      const off = Math.min(this.offset(prev), this.len(side) - 0.2);
      this.players[prev].pauseVideo();
      const p = this.players[side]; p.seekTo(this.segs[side].start + off, true); p.unMute(); p.playVideo();
    }
    this.markDecks();
    if (announce) live(`עכשיו: ${this.label(side)}`);
  }
  markDecks() {
    const on = side => this.playing && (this.mode === 'mix' || side === this.active);
    $$('.deck', this.root).forEach(d => d.classList.toggle('on', on(d.dataset.side)));
    $$('[data-cue]', this.root).forEach(c => {
      const side = c.dataset.cue, sg = this.segs[side];
      // במצב עריכה צריך גישה לפס של YouTube גם בעצירה, ולכן השכבה מופיעה רק עד ההשמעה הראשונה
      c.hidden = on(side) || this.failed[side] || !!this.blocked?.[side] || (this.cfg.editable && this.started);
      const sw = this.playing && this.mode !== 'mix';
      $('[data-cuetxt]', c).textContent = sw ? "עברו לשיר הזה" : 'השמיעו את הקטע הדומה';
      c.classList.toggle('sw', sw);
      const who = this.cfg.neutral ? this.label(side) : `${this.songs[side].title}, ${this.songs[side].artist}`;
      c.setAttribute('aria-label', `${sw ? 'מעבר אל' : 'השמעת הקטע הדומה של'} ${who}, ${fmt(sg.start)} עד ${fmt(sg.end)}`);
    });
  }
  setPlayBtn() { const b = $('[data-play]', this.root); b.innerHTML = this.playing ? `${ICON.pause}<span>עצירה</span>` : `${ICON.play}<span>השמעה</span>`; }
  loopTick() {
    if (!document.body.contains(this.root)) return this.destroy();
    for (const side of ['a', 'b']) {
      const p = this.players[side]; if (!p || !this.ready[side] || !p.getCurrentTime) continue;
      this.setAd(side, this.inAd(side));
      if (this.ad[side]) continue;
      const off = this.offset(side), L = this.len(side), f = Math.min(1, off / L);
      const bars = $$(`[data-tl="${side}"] i`, this.root); const n = Math.round(f * bars.length);
      bars.forEach((el, i) => el.classList.toggle('p', i < n));
      const cur = $(`[data-cur="${side}"]`, this.root); if (cur) cur.textContent = fmt(p.getCurrentTime());
      const mp = $(`[data-map="${side}"]`, this.root); if (mp && +mp.dataset.dur) $('b', mp).style.insetInlineStart = Math.min(100, p.getCurrentTime() / +mp.dataset.dur * 100) + '%';
      const tl = $(`[data-tl="${side}"]`, this.root); if (tl) tl.setAttribute('aria-valuenow', Math.round(off));
      // מעקב האזנה (לצורך הצבעה)
      const audible = this.playing && p.getPlayerState() === 1 && (this.mode === 'mix' || this.active === side);
      if (audible) { this.heard[side] += 0.15; if (this.cfg.onListen) this.cfg.onListen(this.heard); }
    }
    // שומר: רק מה שאמור להתנגן מתנגן. seekTo על נגן שלא התחיל מפעיל אותו, ולכן עוצרים אותו מיד.
    // נגינה שהתחילה מכפתור הנגן של YouTube עצמו (בלי פקודה שלנו לאחרונה) מאומצת כבחירת המשתמש.
    for (const side of ['a', 'b']) {
      const p = this.players[side]; if (!p || !this.ready[side] || !p.getPlayerState || this.ad[side]) continue;
      const stt = p.getPlayerState();
      if (stt === 2) this.hold[side] = false;
      if (stt !== 1) continue;
      const allowed = this.playing && (this.mode === 'mix' || (this.dual && !this.solo) || side === this.active);
      if (allowed) continue;
      if (this.hold[side]) { p.pauseVideo(); continue; }
      const other = side === 'a' ? 'b' : 'a';
      if (this.mode !== 'ab') this.setModeQuiet('ab');
      this.playing = true; this.solo = true; this.active = side; this.cmdAt = Date.now();
      const po = this.players[other]; if (po && po.pauseVideo) po.pauseVideo();
      p.unMute();
      this.root.querySelectorAll('[data-to]').forEach(b => b.setAttribute('aria-pressed', b.dataset.to === side));
      this.setPlayBtn(); this.markDecks();
    }
    if (!this.playing) return;
    if (this.ad.a || this.ad.b) return;
    const act = this.active, L = this.len(act), off = this.offset(act);
    if (this.mode === 'seq') {
      if (off >= L) {
        if (this.seqStage === 'a') {
          this.seqStage = 'gap'; this.players.a.pauseVideo();
          setTimeout(() => { if (!this.playing) return; if (this.failed.b) return this.pause(); this.cmdAt = Date.now(); this.seqStage = 'b'; this.active = 'b'; const p = this.players.b; p.seekTo(this.segs.b.start, true); p.unMute(); p.playVideo(); this.markDecks(); live(`עכשיו: ${this.label('b')}`); }, 700);
        } else if (this.seqStage === 'b') {
          if (this.loop) { this.play(); } else { this.players.b.pauseVideo(); this.active = 'a'; this.pause(); }
        }
      }
      return;
    }
    const driver = this.mode === 'mix' ? (this.len('a') >= this.len('b') ? 'a' : 'b') : act;
    if (this.offset(driver) >= this.len(driver)) {
      if (this.cfg.editable && !this.loop) return;
      if (this.loop) { this.seekBoth(0, driver); }
      else { this.pause(); this.seekBoth(0, driver); }
      return;
    }
    // תיקון סחיפה במצב כפול
    if ((this.dual && !this.solo || this.mode === 'mix') && this.playing && !this.failed.a && !this.failed.b) {
      const other = driver === 'a' ? 'b' : 'a'; const o = this.offset(driver);
      if (o < this.len(other) - 0.3 && Math.abs(this.offset(other) - o) > 0.35) this.players[other].seekTo(this.segs[other].start + o, true);
      const po = this.players[other]; if (po.getPlayerState && po.getPlayerState() !== 1 && o < this.len(other) - 0.3) po.playVideo();
    }
  }
  key(e) {
    if (e.code === 'Space') { e.preventDefault(); this.playing ? this.pause() : this.play(); }
    else if (e.code === 'KeyX') this.switchTo(this.active === 'a' ? 'b' : 'a', true);
    else if (e.code === 'Digit1') this.switchTo('a', true);
    else if (e.code === 'Digit2') this.switchTo('b', true);
    else if (e.code === 'KeyL') { const c = $('[data-loop]', this.root); c.checked = !c.checked; c.onchange({ target: c }); }
  }
  destroy() {
    clearInterval(this.tick); window.removeEventListener('sf-consent', this._onConsent);
    Object.values(this.players).forEach(p => { try { p.destroy(); } catch {} });
    if (current === this) current = null;
  }
}
let current = null;
document.addEventListener('keydown', e => {
  if (!current || e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target; if (t.closest && t.closest('input,textarea,select,button,a,[role=slider]')) return;
  current.key(e);
});

// ================================================================
//  רכיבי תצוגה
// ================================================================
const statusBadge = p => `<span class="badge s-${p.status}" title="${esc(STATUS[p.status]?.info)}">${esc(STATUS[p.status]?.label || p.status)}</span>`;
const timingBadge = p => p.timing === 'verified' ? `<span class="badge t-ok">${ICON.check} תזמון מאומת</span>` : `<span class="badge t-est" title="נקודות הקטע הוערכו ועדיין לא אומתו בהאזנה">תזמון מוערך</span>`;
function card(p) {
  const A = S.songs[p.a], B = S.songs[p.b];
  return `<a class="pcard" href="/pair/${p.id}" data-link>
    <div class="pcard-art" aria-hidden="true">
      <img class="ia" src="https://i.ytimg.com/vi/${A.yt}/mqdefault.jpg" alt="" loading="lazy">
      <img class="ib" src="https://i.ytimg.com/vi/${B.yt}/mqdefault.jpg" alt="" loading="lazy">
      <span class="pcard-vs">VS</span>
    </div>
    <div class="pcard-body">
      <div class="pcard-songs">
        <div class="sb"><span class="sw" aria-hidden="true"></span><b dir="auto">${esc(B.title)}</b><small dir="auto">${esc(B.artist)}</small></div>
        <div class="sa"><span class="sw" aria-hidden="true"></span><b dir="auto">${esc(A.title)}</b><small dir="auto">${esc(A.artist)}</small></div>
      </div>
      <p>${esc(p.summary)}</p>
      <div class="tags">${statusBadge(p)}</div>
    </div>
  </a>`;
}

// ================================================================
//  עמודים
// ================================================================
const main = () => $('#main');
function setTitle(t) { document.title = t ? `${t} | נשמע מוכר` : 'נשמע מוכר — שירים דומים, תשמעו בעצמכם'; }

function pageHome() {
  setTitle('');
  const pairs = S.data.pairs;
  const feat = pairs.find(p => p.featured && p.timing === 'verified') || pairs.find(p => p.featured) || pairs[0];
  const il = pairs.filter(p => p.region === 'il'), intl = pairs.filter(p => p.region === 'intl');
  main().innerHTML = `
    <section class="hero">
      <span class="eyebrow"><span class="dot" aria-hidden="true"></span>מוזיאון של השפעות במוזיקה</span>
      <h1>שמעתם את זה <span class="hb">פעם</span>,<br>או <span class="ha">פעמיים</span>?</h1>
      <p class="lead">משווים את הקטע הדומה בשני שירים, בלחיצה אחת, ומחליטים לבד. בלי כותרות מפוצצות ובלי האשמות: רק אוזניים, מקורות והקשר.</p>
      <div class="btn-row"><a class="btn primary" href="/random" data-link>${ICON.dice} הפתיעו אותי</a><a class="btn" href="/explore" data-link>לכל ${pairs.length} הזוגות</a></div>
    </section>
    ${feat ? `<section aria-labelledby="feat-h">
      <div class="section-head"><h2 id="feat-h">זוג נבחר: <span dir="auto">${esc(S.songs[feat.b].title)}</span> מול <span dir="auto">${esc(S.songs[feat.a].title)}</span></h2><a class="btn ghost" href="/pair/${feat.id}" data-link>לעמוד הזוג ←</a></div>
      <div id="featCompare"></div>
      <ol class="steps" aria-label="איך זה עובד" style="margin-top:14px"><li>מנגנים את הקטע הדומה</li><li>מחליפים בין שני השירים באותה נקודה בדיוק</li><li>מצביעים כמה זה נשמע לכם דומה</li></ol>
    </section>` : ''}
    ${pairs.length > 6 ? `<section aria-labelledby="new-h"><div class="section-head"><h2 id="new-h">נוספו לאחרונה</h2></div><div class="grid">${pairs.slice(-3).reverse().map(card).join('')}</div></section>` : ''}
    <section aria-labelledby="il-h"><div class="section-head"><h2 id="il-h">מהארץ</h2><a class="btn ghost" href="/explore?r=il" data-link>הכול ←</a></div><div class="grid">${il.slice(0, 6).map(card).join('')}</div></section>
    <section aria-labelledby="w-h"><div class="section-head"><h2 id="w-h">מהעולם: מבתי המשפט ועד הסמפלים</h2><a class="btn ghost" href="/explore?r=intl" data-link>הכול ←</a></div><div class="grid">${intl.slice(0, 6).map(card).join('')}</div></section>
    ${S.flags.submissions ? `<section class="panel" style="margin-top:40px;text-align:center"><h2>שמעתם משהו מוכר?</h2><p class="muted">שתפו זוג שירים, סמנו את הקטע הדומה, ואחרי בדיקה הוא יעלה לאתר.</p><a class="btn primary" href="/submit" data-link>שתפו זוג</a></section>` : ''}`;
  if (feat) mountCompare($('#featCompare'), feat);
}

function mountCompare(el, p, extra = {}) {
  if (current) current.destroy();
  current = new Compare(el, { songA: S.songs[p.a], songB: S.songs[p.b], segA: p.segA, segB: p.segB, labels: pairLabels(p), ...extra });
  return current;
}

function pageExplore() {
  setTitle('כל הזוגות');
  const q = new URLSearchParams(location.search);
  const st = { r: q.get('r') || 'all', s: q.get('s') || 'all', d: q.get('d') || 'all', sort: q.get('sort') || 'default', text: q.get('q') || '' };
  const pairs = S.data.pairs;
  const usedDims = Object.entries(DIMS).filter(([k]) => pairs.some(p => p.dims.includes(k)));
  const chips = (key, label, items) => `<div class="filters" role="group" aria-label="${label}">${items.map(([v, l]) => `<button class="chip" data-f="${key}" data-v="${v}" aria-pressed="${st[key] === v}">${l}</button>`).join('')}</div>`;
  main().innerHTML = `
    <section class="pair-head"><h1>כל הזוגות</h1><p class="muted">${pairs.length} זוגות. כל זוג מסומן לפי מה שידוע עליו: עיבוד, דגימה, פסק דין, הסדר או אזכור בתקשורת.</p></section>
    <div class="explore-bar">
      <label class="sr" for="q">חיפוש שיר או אמן</label>
      <input id="q" class="search" type="search" placeholder="חיפוש שיר, אמן או נושא…" value="${esc(st.text)}">
      <label class="sr" for="sort">מיון</label>
      <select id="sort" class="input sort">
        <option value="default">מיון: מומלץ</option><option value="new">השיר המאוחר: מהחדש לישן</option><option value="old">השיר המוקדם: מהישן לחדש</option><option value="gap">הפער הגדול ביותר בשנים</option><option value="az">לפי שם השיר</option>
      </select>
    </div>
    ${chips('r', 'סינון לפי מקור', [['all', 'הכול'], ['il', 'מהארץ'], ['intl', 'מהעולם']])}
    ${chips('s', 'סינון לפי סטטוס', [['all', 'כל הסטטוסים'], ...Object.entries(STATUS).filter(([k]) => pairs.some(p => p.status === k)).map(([k, v]) => [k, v.label])])}
    ${chips('d', 'סינון לפי מה דומה', [['all', 'כל סוגי הדמיון'], ...usedDims])}
    <p class="muted" aria-live="polite" id="count" style="margin:0 0 12px"></p>
    <div class="grid" id="list"></div>`;
  $('#sort').value = st.sort;
  const norm = x => (x || '').toLowerCase().normalize('NFKD').replace(/[֑-ׇ]/g, '').replace(/[^\p{L}\p{N} ]/gu, '');
  const sorters = {
    default: () => 0,
    new: (x, y) => (S.songs[y.b].year || 0) - (S.songs[x.b].year || 0),
    old: (x, y) => (S.songs[x.a].year || 9999) - (S.songs[y.a].year || 9999),
    gap: (x, y) => ((S.songs[y.b].year || 0) - (S.songs[y.a].year || 0)) - ((S.songs[x.b].year || 0) - (S.songs[x.a].year || 0)),
    az: (x, y) => S.songs[x.b].title.localeCompare(S.songs[y.b].title, 'he'),
  };
  const sync = () => {
    const u = new URLSearchParams();
    for (const k of ['r', 's', 'd']) if (st[k] !== 'all') u.set(k, st[k]);
    if (st.sort !== 'default') u.set('sort', st.sort);
    if (st.text.trim()) u.set('q', st.text.trim());
    history.replaceState({}, '', '/explore' + (u.toString() ? '?' + u : ''));
  };
  const draw = () => {
    const t = norm(st.text.trim());
    const list = pairs.filter(p => (st.r === 'all' || p.region === st.r) && (st.s === 'all' || p.status === st.s) && (st.d === 'all' || p.dims.includes(st.d)) &&
      (!t || [S.songs[p.a], S.songs[p.b]].some(s => norm(s.title + ' ' + s.artist).includes(t)) || norm(p.summary + ' ' + (p.detail || '')).includes(t))).sort(sorters[st.sort] || sorters.default);
    $('#list').innerHTML = list.length ? list.map(card).join('') : `<div class="empty">לא נמצאו זוגות. נסו סינון אחר${S.flags.submissions ? ', או <a href="/submit" data-link>שתפו זוג חדש</a>' : ''}.</div>`;
    $('#count').textContent = list.length === pairs.length ? `מוצגים כל ${pairs.length} הזוגות` : `${list.length} מתוך ${pairs.length} זוגות`;
    sync();
  };
  $$('[data-f]').forEach(b => b.onclick = () => { st[b.dataset.f] = b.dataset.v; $$(`[data-f="${b.dataset.f}"]`).forEach(x => x.setAttribute('aria-pressed', x === b)); draw(); });
  $('#q').oninput = e => { st.text = e.target.value; draw(); };
  $('#sort').onchange = e => { st.sort = e.target.value; draw(); };
  draw();
}

function pagePair(id) {
  const p = S.data.pairs.find(x => x.id === id);
  if (!p) return pageNotFound();
  const A = S.songs[p.a], B = S.songs[p.b];
  setTitle(`${B.title} מול ${A.title}`);
  store.set('seen', [...new Set([...store.get('seen', []), p.id])].slice(-200));
  const related = S.data.pairs.filter(x => x.id !== p.id && [x.a, x.b].some(s => s === p.a || s === p.b));
  // המלצות: קודם זוגות עם אותם שירים, אחר כך לפי מימדים משותפים ואותו אזור
  const score = x => x.dims.filter(d => p.dims.includes(d)).length * 2 + (x.region === p.region ? 1 : 0) + (x.status === p.status ? 1 : 0);
  const more = S.data.pairs.filter(x => x.id !== p.id && !related.includes(x)).sort((x, y) => score(y) - score(x)).slice(0, Math.max(0, 3 - related.length));
  const list = S.data.pairs, i = list.indexOf(p);
  const prev = list[(i - 1 + list.length) % list.length], next = list[(i + 1) % list.length];
  main().innerHTML = `
    <section class="pair-head">
      <div class="tags">${statusBadge(p)} ${timingBadge(p)} ${p.dims.map(d => `<span class="tag">${esc(DIMS[d] || d)}</span>`).join('')}</div>
      <h1><span class="hb" dir="auto">${esc(B.title)}</span><span class="vs">מול</span><span class="ha" dir="auto">${esc(A.title)}</span></h1>
      <p class="lead muted" style="margin:0">${esc(p.summary)}</p>
    </section>
    <div id="cmp"></div>
    <nav class="pair-nav" aria-label="מעבר בין זוגות">
      <a class="btn ghost" href="/pair/${prev.id}" data-link rel="prev">→ הקודם</a>
      <a class="btn ghost" href="/random" data-link>${ICON.dice} זוג אקראי</a>
      <a class="btn ghost" href="/pair/${next.id}" data-link rel="next">הבא ←</a>
    </nav>
    ${p.timing !== 'verified' ? `<p class="est-note" style="margin-top:12px">${ICON.warn}<span>נקודות הקטע בזוג הזה <b>הוערכו</b> ועדיין לא אומתו בהאזנה. אם הקטע לא מדויק, אפשר <button class="btn ghost" style="min-height:0;padding:2px 10px" data-fix>להציע תזמון מדויק</button>.</span></p>` : ''}
    <div class="cols">
      <div>
        <section class="panel" aria-labelledby="what-h">
          <h2 id="what-h">מה ידוע על הזוג</h2>
          <p>${esc(p.detail)}</p>
          <dl class="facts">
            <dt>סטטוס</dt><dd>${esc(STATUS[p.status]?.label)}: ${esc(STATUS[p.status]?.info)}</dd>
            ${p.outcome ? `<dt>תוצאה / מצב</dt><dd>${esc(p.outcome)}</dd>` : ''}
            <dt>${pairLabels(p)[0]}</dt><dd><span dir="auto">${esc(A.title)}</span>, <span dir="auto">${esc(A.artist)}</span> (${A.year || '—'})</dd>
            <dt>${pairLabels(p)[1]}</dt><dd><span dir="auto">${esc(B.title)}</span>, <span dir="auto">${esc(B.artist)}</span> (${B.year || '—'})</dd>
            ${A.year && B.year ? `<dt>הפער</dt><dd>${B.year - A.year === 0 ? 'יצאו באותה שנה' : B.year - A.year === 1 ? 'שנה אחת' : B.year - A.year === 2 ? 'שנתיים' : `${B.year - A.year} שנים`}</dd>` : ''}
          </dl>
          ${p.sources?.length ? `<h3 style="margin-top:14px">מקורות</h3><ul class="sources">${p.sources.map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener nofollow">${esc(s.title)} ↗</a></li>`).join('')}</ul>` : ''}
          ${p.creatorNote ? `<h3 style="margin-top:14px">עמדת היוצרים</h3><p>${esc(p.creatorNote)}</p>` : ''}
          <p class="disclaimer">"המוקדם" ו"המאוחר" מציינים רק את סדר היציאה, ולא קובעים מי הושפע ממי. דמיון בין שירים אינו בהכרח העתקה. התוכן כאן מתאר את מה שפורסם ואת מה שאפשר לשמוע, ואינו קובע שמישהו העתיק. יוצרים מוזמנים <a href="#" data-report="creator">להוסיף את עמדתם</a>.</p>
        </section>
        ${related.length ? `<section style="margin-top:24px"><h2>עוד עם אותם שירים</h2><div class="grid">${related.map(card).join('')}</div></section>` : ''}
        ${more.length ? `<section style="margin-top:24px"><h2>אולי יעניין אתכם גם</h2><div class="grid">${more.map(card).join('')}</div></section>` : ''}
      </div>
      <aside>
        ${S.flags.publicScore ? `<section class="panel vote" aria-labelledby="vote-h">
          <h2 id="vote-h">כמה זה נשמע לכם דומה?</h2>
          <div class="listened" aria-live="polite"><span data-h="a">${pairLabels(p)[0]}: לא הושמע</span><span data-h="b">${pairLabels(p)[1]}: לא הושמע</span></div>
          <div class="scale" role="group" aria-label="דירוג דמיון מ־1 עד 5">${[1, 2, 3, 4, 5].map(n => `<button data-score="${n}" disabled aria-label="${n} מתוך 5">${n}</button>`).join('')}</div>
          <div class="scale-labels"><span>בכלל לא</span><span>כמעט זהה</span></div>
          <p class="muted" data-vhint style="font-size:.85rem;margin:0">כדי להצביע, האזינו לפחות כמה שניות לכל אחד מהשירים. התוצאות יוצגו אחרי שתצביעו.</p>
          <div class="dist" data-dist hidden></div>
        </section>` : ''}
        <section class="panel" aria-labelledby="share-h">
          <h2 id="share-h">שיתוף</h2>
          <div class="share-row">
            <button class="btn primary" data-share>${ICON.share} שיתוף</button>
            <a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`נשמע לכם מוכר? ${B.title} מול ${A.title} ${location.origin}/pair/${p.id}`)}">וואטסאפ</a>
            <button class="btn" data-copy>העתקת קישור</button>
          </div>
        </section>
        <section class="panel">
          <h2>משהו לא בסדר?</h2>
          <div class="btn-row">
            <button class="btn" data-fix>הצעת תזמון מדויק</button>
            <button class="btn" data-report="error">דיווח על טעות</button>
            <button class="btn" data-report="takedown">בקשת הסרה</button>
          </div>
          <div data-reportbox></div>
        </section>
      </aside>
    </div>`;

  const v = voted()[p.id];
  const cmp = mountCompare($('#cmp'), p, {
    onListen: heard => {
      const okA = heard.a >= 4, okB = heard.b >= 4;
      const ha = $('[data-h="a"]'), hb = $('[data-h="b"]');
      const [la, lb] = pairLabels(p);
      if (ha) { ha.textContent = okA ? `✓ ${la}: הושמע` : `${la}: עוד לא מספיק`; ha.className = okA ? 'ok' : ''; }
      if (hb) { hb.textContent = okB ? `✓ ${lb}: הושמע` : `${lb}: עוד לא מספיק`; hb.className = okB ? 'ok' : ''; }
      if (okA && okB && !voted()[p.id]) $$('[data-score]').forEach(b => b.disabled = false);
    },
  });
  if (S.flags.publicScore) {
    const showDist = sc => {
      const d = $('[data-dist]'); if (!d || !sc) return; d.hidden = false;
      const max = Math.max(1, ...sc.counts);
      d.innerHTML = `<p style="margin:0;font-weight:700">${sc.total} הצבעות${v || voted()[p.id] ? ` · הדירוג שלכם: ${voted()[p.id]}` : ''}</p>` + sc.counts.map((c, i) => `<div class="dist-row"><span>${i + 1}</span><span class="dist-bar"><i style="width:${(c / max) * 100}%"></i></span><span>${c}</span></div>`).reverse().join('');
      const h = $('[data-vhint]'); if (h) h.hidden = true;
    };
    if (v) { $$('[data-score]').forEach(b => { b.disabled = true; if (+b.dataset.score === v) b.style.borderColor = 'var(--ink)'; }); showDist(S.data.scores?.[p.id]); }
    $$('[data-score]').forEach(b => b.onclick = async () => {
      const score = +b.dataset.score;
      try {
        const sc = await api('/api/vote/' + p.id, { method: 'POST', body: JSON.stringify({ score, voter: voterId(), listened: true }) });
        const all = voted(); all[p.id] = score; store.set('voted', all);
        $$('[data-score]').forEach(x => x.disabled = true); b.style.borderColor = 'var(--ink)';
        showDist(sc); live(`הצבעתם ${score}. סך הכול ${sc.total} הצבעות.`);
      } catch (e) { toast(e.message); }
    });
  }
  const url = `${location.origin}/pair/${p.id}`;
  $('[data-share]').onclick = async () => {
    if (navigator.share) { try { await navigator.share({ title: `${B.title} מול ${A.title}`, text: 'נשמע לכם מוכר? תשמעו בעצמכם:', url }); } catch {} }
    else { navigator.clipboard?.writeText(url); toast('הקישור הועתק'); }
  };
  $('[data-copy]').onclick = () => { navigator.clipboard?.writeText(url); toast('הקישור הועתק'); };
  $$('[data-fix]').forEach(b => b.onclick = () => openFix(p));
  $$('[data-report]').forEach(b => b.onclick = e => { e.preventDefault(); openReport(p, b.dataset.report); });
}

function openFix(p) {
  const box = $('[data-reportbox]');
  box.innerHTML = `<div style="margin-top:14px" class="form">
    <p class="muted" style="margin:0">נגנו כל שיר בנגן שלמעלה, ולחצו "סמנו התחלה/סוף כאן" בדיוק ברגע הדומה. אחר כך שלחו.</p>
    <p class="num" data-fixvals></p>
    ${VIA_ISSUE ? STATIC_NOTE : ''}
    <button class="btn primary" data-sendfix>שליחת התזמון לבדיקה</button></div>`;
  const segs = { a: { ...p.segA }, b: { ...p.segB } };
  const show = () => $('[data-fixvals]').textContent = `${pairLabels(p)[0]} ${fmt(segs.a.start)}–${fmt(segs.a.end)} · ${pairLabels(p)[1]} ${fmt(segs.b.start)}–${fmt(segs.b.end)}`;
  show();
  const keep = current; const el = $('#cmp');
  mountCompare(el, p, { editable: true, onChange: s => { segs.a = s.a; segs.b = s.b; show(); } });
  if (keep && keep !== current) keep.destroy();
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const viaIssue = (link = false) => {
    const [la, lb] = pairLabels(p);
    const t = `הצעת תזמון: ${S.songs[p.b].title} מול ${S.songs[p.a].title}`, b = `זוג: ${location.origin}/pair/${p.id}\n\n${la}: ${fmt(segs.a.start)}–${fmt(segs.a.end)}\n${lb}: ${fmt(segs.b.start)}–${fmt(segs.b.end)}\n\n\`\`\`json\n${JSON.stringify({ pairId: p.id, segA: segs.a, segB: segs.b })}\n\`\`\``;
    if (link) { box.innerHTML = issueLink(t, b); return; }
    openIssue(t, b);
    box.innerHTML = '<p class="okmsg">נפתח חלון GitHub עם ההצעה. תודה!</p>';
  };
  $('[data-sendfix]').onclick = async () => {
    if (VIA_ISSUE) return viaIssue();
    try {
      await api('/api/submissions', { method: 'POST', body: JSON.stringify({ kind: 'timing', pairId: p.id, a: { yt: S.songs[p.a].yt, seg: segs.a }, b: { yt: S.songs[p.b].yt, seg: segs.b } }) });
      box.innerHTML = '<p class="okmsg">תודה! התזמון נשלח לבדיקה.</p>';
    } catch (e) { if (STATIC && down(e)) viaIssue(true); else toast(e.message); }
  };
}

function openReport(p, type) {
  const titles = { error: 'דיווח על טעות', takedown: 'בקשת הסרה', creator: 'עמדת היוצר/ת' };
  const box = $('[data-reportbox]');
  box.innerHTML = `<form class="form" style="margin-top:14px" data-rform>
    <h3>${titles[type]}</h3>
    ${type === 'creator' ? '<p class="muted" style="margin:0">אם אתם יוצרים, מפיקים או מייצגים של אחד השירים, נשמח לפרסם את ההקשר מנקודת המבט שלכם. ההודעה תיבדק ותתווסף לעמוד.</p>' : ''}
    <div class="field"><label for="rm">פרטים</label><textarea id="rm" class="input" required minlength="5"></textarea></div>
    ${VIA_ISSUE ? STATIC_NOTE : `<div class="field"><label for="rc">דרך ליצור קשר (רשות)</label><input id="rc" class="input" autocomplete="email"><span class="hint">משמש רק כדי לחזור אליכם בנוגע לפנייה, ונמחק בסיום הטיפול.</span></div>`}
    <button class="btn primary">שליחה</button><p data-rmsg></p></form>`;
  $('#rm').focus();
  $('[data-rform]').onsubmit = async e => {
    e.preventDefault();
    const viaIssue = (link = false) => {
      const pt = p ? `${S.songs[p.b].title} מול ${S.songs[p.a].title}` : 'כללי';
      const t = `${titles[type]}: ${pt}`, b = `${$('#rm').value}\n\n${p ? `זוג: ${location.origin}/pair/${p.id}` : ''}`;
      if (link) { box.innerHTML = issueLink(t, b); return; }
      openIssue(t, b);
      box.innerHTML = '<p class="okmsg">נפתח חלון GitHub עם הפנייה. תודה!</p>';
    };
    if (VIA_ISSUE) return viaIssue();
    try {
      await api('/api/report', { method: 'POST', body: JSON.stringify({ type, pairId: p?.id || '', message: $('#rm').value, contact: $('#rc').value }) });
      box.innerHTML = '<p class="okmsg">התקבל, תודה. נטפל בפנייה בהקדם.</p>';
    } catch (err) {
      if (STATIC && down(err)) return viaIssue(true);
      $('[data-rmsg]').innerHTML = `<span class="err">${esc(err.message)}</span>`;
    }
  };
}

// ---------- הגשה ----------
function pageSubmit() {
  setTitle('שתפו זוג');
  if (!S.flags.submissions) { main().innerHTML = '<div class="empty" style="margin-top:40px">ההגשות סגורות כרגע.</div>'; return; }
  const st = { a: null, b: null, segA: { start: 0, end: 20 }, segB: { start: 0, end: 20 } };
  main().innerHTML = `
    <section class="pair-head"><h1>שתפו זוג שירים</h1><p class="muted">אחרי בדיקה ידנית הזוג יעלה לאתר. הנגן כאן הוא אותו נגן ההשוואה, כך שאפשר לבדוק את הקטע לפני השליחה.</p></section>
    <div class="guide"><b>לפני ששולחים:</b><ul>
      <li>תארו מה דומה (מנגינה, ביט, פזמון), ולא מי "גנב". אנחנו לא מפרסמים האשמות.</li>
      <li>עדיף קישור לערוץ הרשמי של האמן.</li>
      <li>אם הדמיון הוזכר בכתבה או בפוסט, צרפו קישור. זה עוזר מאוד לאשר.</li></ul></div>
    <form class="form" id="sf" novalidate style="margin-top:20px">
      <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
      <div class="decks" style="display:grid;gap:16px">
        ${['a', 'b'].map(s => `<div class="field"><label for="u${s}">${s === 'a' ? 'קישור לשיר המוקדם (שיצא קודם)' : 'קישור לשיר המאוחר'}</label>
          <input id="u${s}" class="input" inputmode="url" placeholder="https://www.youtube.com/watch?v=…" dir="ltr">
          <span class="hint" data-info="${s}"></span>
          <div class="meta-row"><input class="input" data-title="${s}" placeholder="שם השיר" aria-label="שם השיר, ${s === 'a' ? 'המוקדם' : 'המאוחר'}" dir="auto"><input class="input" data-artist="${s}" placeholder="אמן/ית" aria-label="שם האמן, ${s === 'a' ? 'המוקדם' : 'המאוחר'}" dir="auto"><input class="input" data-year="${s}" inputmode="numeric" maxlength="4" placeholder="שנה" aria-label="שנת יציאה, ${s === 'a' ? 'המוקדם' : 'המאוחר'}" dir="ltr"></div>
          <span class="hint" data-yhint="${s}"></span></div>`).join('')}
      </div>
      <div id="subCmp"></div>
      <p class="num" data-segs></p>
      <fieldset><legend>מה דומה?</legend><div class="checks">${Object.entries(DIMS).map(([k, v]) => `<label><input type="checkbox" value="${k}">${v}</label>`).join('')}</div></fieldset>
      <div class="field"><label for="sst">מה ידוע על הזוג?</label>
        <select id="sst" class="input"><option value="community">שמעתי דמיון בעצמי</option><option value="media">הוזכר בכתבה או בפוסט</option><option value="sample">דגימה (סמפל)</option><option value="official">גרסה או עיבוד מוצהרים</option><option value="ruled">היה הליך משפטי</option></select></div>
      <div class="field"><label for="ssum">משפט אחד על הדמיון</label><textarea id="ssum" class="input" maxlength="300" placeholder="למשל: הפזמון של השיר החדש עולה באותו מהלך מלודי כמו בבית של המקור"></textarea></div>
      <div class="field"><label for="ssrc">קישור למקור (כתבה, פוסט, פסק דין)</label><input id="ssrc" class="input" dir="ltr" inputmode="url"></div>
      <div class="field"><label for="snick">כינוי (רשות, יוצג כ"הוצע על ידי")</label><input id="snick" class="input" maxlength="40"></div>
      <label class="checks"><span><input type="checkbox" id="sagree"> קראתי את <a href="/legal" data-link>תנאי השימוש</a>, והתיאור שלי מתאר דמיון ולא מאשים איש.</span></label>
      <div><button class="btn primary">שליחה לבדיקה</button></div>
      <p data-msg aria-live="polite"></p>
    </form>`;
  const showSegs = () => $('[data-segs]').textContent = st.a && st.b ? `הקטע: המוקדם ${fmt(st.segA.start)}–${fmt(st.segA.end)} · המאוחר ${fmt(st.segB.start)}–${fmt(st.segB.end)}` : '';
  const tryMount = () => {
    if (!st.a || !st.b) return;
    const fake = { a: 'x-a', b: 'x-b', segA: st.segA, segB: st.segB };
    const song = s => ({ title: $(`[data-title="${s}"]`).value || st[s].title, artist: $(`[data-artist="${s}"]`).value, yt: st[s].id, year: $(`[data-year="${s}"]`).value });
    S.songs['x-a'] = song('a'); S.songs['x-b'] = song('b');
    mountCompare($('#subCmp'), fake, { editable: true, onChange: s => { st.segA = s.a; st.segB = s.b; showSegs(); } });
    showSegs();
    $('#subCmp').insertAdjacentHTML('afterbegin', '<p class="muted">נגנו כל שיר, ולחצו "סמנו התחלה כאן" ו"סמנו סוף כאן" ברגעים הדומים.</p>');
  };
  ['a', 'b'].forEach(s => $('#u' + s).onchange = async e => {
    const info = $(`[data-info="${s}"]`); info.textContent = 'בודקים…';
    try {
      const j = await api('/api/oembed?url=' + encodeURIComponent(e.target.value)); st[s] = j;
      const m = j.meta || {};
      info.innerHTML = `✓ נמצא ב־YouTube: <span dir="auto">${esc(j.title)}</span>. מילאנו את הפרטים, ואפשר לתקן אותם.`;
      // ממלאים רק שדות ריקים או כאלה שמולאו אוטומטית קודם, כדי לא לדרוס תיקון של המשתמש
      const fill = (k, v) => { const el = $(`[data-${k}="${s}"]`); if (v && (!el.value || el.dataset.auto === '1')) { el.value = v; el.dataset.auto = '1'; } };
      fill('title', m.title || j.title); fill('artist', m.artist || j.author); fill('year', m.year ? String(m.year) : '');
      $(`[data-yhint="${s}"]`).textContent = { youtube: 'השנה לפי פרטי השיר ב־YouTube.', catalog: 'השנה לפי מאגר מוזיקה. כדאי לוודא.', upload: 'השנה לפי תאריך ההעלאה ל־YouTube, ולא בהכרח שנת היציאה. כדאי לבדוק.' }[m.yearSource] || 'לא מצאנו את שנת היציאה. אפשר להוסיף אותה ידנית.';
      tryMount();
    }
    catch (err) { st[s] = null; info.innerHTML = `<span class="err">${esc(err.message)}</span>`; }
  });
  // תיקון ידני: מפסיקים למלא אוטומטית את השדה, ומעדכנים את הכותרת בנגן
  $$('#sf [data-title],#sf [data-artist],#sf [data-year]').forEach(el => el.oninput = () => {
    el.dataset.auto = '0';
    const s = el.dataset.title || el.dataset.artist || el.dataset.year, song = S.songs['x-' + s];
    if (!song) return;
    song.title = $(`[data-title="${s}"]`).value; song.artist = $(`[data-artist="${s}"]`).value; song.year = $(`[data-year="${s}"]`).value;
    const d = $(`#subCmp .deck.d${s}`); if (d) { $('.deck-title b', d).textContent = song.title; $('.deck-title small', d).textContent = song.artist; $('.deck-year', d).textContent = song.year; }
  });
  $('#sf').onsubmit = async e => {
    e.preventDefault();
    const msg = $('[data-msg]');
    if (!st.a || !st.b) { msg.innerHTML = '<span class="err">צריך שני קישורי YouTube תקינים</span>'; return; }
    const payload = {
      website: e.target.website.value,
      a: { yt: st.a.id, title: $('[data-title="a"]').value || st.a.title, artist: $('[data-artist="a"]').value, year: $('[data-year="a"]').value, seg: st.segA },
      b: { yt: st.b.id, title: $('[data-title="b"]').value || st.b.title, artist: $('[data-artist="b"]').value, year: $('[data-year="b"]').value, seg: st.segB },
      dims: $$('#sf .checks input[type=checkbox][value]:checked').map(i => i.value),
      status: $('#sst').value, summary: $('#ssum').value, source: $('#ssrc').value, nick: $('#snick').value, agree: $('#sagree').checked,
    };
    try { await api('/api/submissions', { method: 'POST', body: JSON.stringify(payload) }); main().innerHTML = `<div class="panel" style="margin-top:40px;text-align:center"><h1>תודה! 🎧</h1><p>הזוג נשלח לבדיקה, ואם יאושר הוא יופיע באתר.</p><a class="btn primary" href="/" data-link>חזרה לעמוד הבית</a></div>`; }
    catch (err) { msg.innerHTML = `<span class="err">${esc(err.message)}</span>${err.body?.pairId ? ` <a href="/pair/${err.body.pairId}" data-link>לזוג הקיים</a>` : ''}`; }
  };
}

// ---------- משחק: מה יצא קודם? ----------
// סבב של עד 10 זוגות בלי חזרות. ההתקדמות נשמרת בדפדפן, כך שרענון לא מאפס את הסבב.
const ROUND = 10;
function newRound() {
  const pool = S.data.pairs.filter(p => S.songs[p.a].year && S.songs[p.b].year && S.songs[p.a].year !== S.songs[p.b].year).map(p => p.id);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const r = { ids: pool.slice(0, ROUND), i: 0, ok: 0, answers: [] };
  store.set('round', r); return r;
}
function pageGame() {
  setTitle('משחק: מה יצא קודם?');
  if (!S.flags.game) return pageNotFound();
  let r = store.get('round', null);
  if (!r || !r.ids?.length || r.ids.some(id => !S.data.pairs.find(p => p.id === id))) r = newRound();
  if (!r.ids.length) { main().innerHTML = '<div class="empty" style="margin-top:40px">אין עדיין מספיק זוגות למשחק.</div>'; return; }
  const best = store.get('gameBest', null);
  if (r.i >= r.ids.length) return gameSummary(r, best);
  const p = S.data.pairs.find(x => x.id === r.ids[r.i]);
  const swap = Math.random() < 0.5;
  main().innerHTML = `
    <section class="pair-head"><h1>מה יצא קודם?</h1><p class="muted">שני שירים דומים, בלי שמות על המסך. הקשיבו ונחשו איזה מהם יצא קודם. (הנגן הוא של YouTube, ולפעמים הוא מסגיר את התשובה. נסו לא להציץ 😉)</p>
    <div class="game-score"><span>זוג ${r.i + 1} מתוך ${r.ids.length}</span><span>נכונות: ${r.ok}</span>${best ? `<span>השיא שלכם: ${best.ok}/${best.of}</span>` : ''}</div>
    <div class="dist-bar" style="margin-top:10px" role="progressbar" aria-label="התקדמות בסבב" aria-valuemin="0" aria-valuemax="${r.ids.length}" aria-valuenow="${r.i}"><i style="width:${r.i / r.ids.length * 100}%"></i></div></section>
    <div id="gCmp"></div>
    <div class="panel" style="margin-top:16px;display:grid;gap:12px">
      <div class="choice"><button class="btn a" data-g="1">שיר 1 יצא קודם</button><button class="btn b" data-g="2">שיר 2 יצא קודם</button></div>
      <p class="reveal" data-rev aria-live="polite"></p>
      <div class="btn-row" data-next hidden><button class="btn primary" data-again>${r.i + 1 < r.ids.length ? 'לזוג הבא' : 'לסיכום הסבב'}</button><a class="btn" href="/pair/${p.id}" data-link>לעמוד הזוג</a></div>
    </div>
    <p style="text-align:center;margin-top:14px"><button class="btn ghost" data-restart>התחלת סבב חדש</button></p>`;
  const first = swap ? { a: p.b, b: p.a, segA: p.segB, segB: p.segA } : p;
  current && current.destroy();
  current = new Compare($('#gCmp'), { songA: S.songs[first.a], songB: S.songs[first.b], segA: first.segA, segB: first.segB, neutral: true });
  $$('.deck.da,.deck.db').forEach(d => d.style.setProperty('--c', 'var(--ink2)'));
  $$('[data-g]').forEach(b => b.onclick = () => {
    const y1 = S.songs[first.a].year, y2 = S.songs[first.b].year;
    const right = (b.dataset.g === '1') === (y1 < y2);
    r.i++; if (right) r.ok++; r.answers.push({ id: p.id, right }); store.set('round', r);
    const s1 = S.songs[first.a], s2 = S.songs[first.b];
    $('[data-rev]').className = 'reveal ' + (right ? 'good' : 'bad');
    $('[data-rev]').innerHTML = `${right ? 'נכון!' : 'לא הפעם.'} שיר 1: <b dir="auto">${esc(s1.title)}</b>, <span dir="auto">${esc(s1.artist)}</span> (${y1}) · שיר 2: <b dir="auto">${esc(s2.title)}</b>, <span dir="auto">${esc(s2.artist)}</span> (${y2})`;
    $$('[data-g]').forEach(x => x.disabled = true); $('[data-next]').hidden = false; $('[data-again]').focus();
  });
  $('[data-again]').onclick = () => { pageGame(); window.scrollTo(0, 0); };
  $('[data-restart]').onclick = () => { newRound(); pageGame(); };
}
function gameSummary(r, best) {
  const of = r.ids.length;
  const isBest = !best || r.ok / of > best.ok / best.of;
  if (isBest) store.set('gameBest', { ok: r.ok, of });
  const verdict = r.ok === of ? 'מושלם! אוזן של היסטוריון מוזיקה.' : r.ok >= of * 0.7 ? 'מרשים. אתם שומעים מי בא קודם.' : r.ok >= of * 0.4 ? 'לא רע בכלל. חלק מהזוגות ממש מבלבלים.' : 'קשה, נכון? הדמיון עושה את שלו.';
  const text = `שיחקתי ב"מה יצא קודם?" וצדקתי ב־${r.ok} מתוך ${of} זוגות של שירים דומים. נסו לנצח אותי:`;
  main().innerHTML = `
    <section class="panel game-end" style="margin-top:32px;text-align:center;display:grid;gap:14px;justify-items:center">
      <h1 style="margin:0">${r.ok} מתוך ${of}</h1>
      <p class="lead" style="margin:0">${verdict}${isBest && best ? ' זה גם שיא חדש!' : ''}</p>
      <div class="btn-row" style="justify-content:center">
        <button class="btn primary" data-share>${ICON.share} שיתוף התוצאה</button>
        <button class="btn" data-restart>סבב חדש</button>
      </div>
    </section>
    <section style="margin-top:24px"><h2>הזוגות בסבב</h2><ul class="round-list">${r.answers.map(a => { const p = S.data.pairs.find(x => x.id === a.id); return p ? `<li class="${a.right ? 'good' : 'bad'}"><span aria-hidden="true">${a.right ? '✓' : '✗'}</span><span class="sr">${a.right ? 'נכון' : 'לא נכון'}: </span><a href="/pair/${p.id}" data-link><span dir="auto">${esc(S.songs[p.b].title)}</span> מול <span dir="auto">${esc(S.songs[p.a].title)}</span></a></li>` : ''; }).join('')}</ul></section>`;
  $('[data-restart]').onclick = () => { newRound(); pageGame(); };
  $('[data-share]').onclick = async () => {
    const url = location.origin + '/game';
    if (navigator.share) { try { await navigator.share({ title: 'מה יצא קודם?', text, url }); } catch {} }
    else { navigator.clipboard?.writeText(`${text} ${url}`); toast('התוצאה הועתקה, אפשר להדביק'); }
  };
}

// ---------- עמודי תוכן ----------
function pageAbout() {
  setTitle('אודות');
  main().innerHTML = `<article class="prose"><section class="pair-head"><h1>אודות נשמע מוכר</h1></section>
  <p><b>נשמע מוכר</b> הוא מוזיאון של השפעות במוזיקה. מוזיקה תמיד נבנתה על מוזיקה: גרסאות, דגימות, מחוות, מהלכי אקורדים שחוזרים כבר מאות שנים, ולפעמים גם דמיון שהגיע עד בית המשפט.</p>
  <p>המטרה שלנו היא לתת לכם לשמוע בעצמכם. לכן כל זוג מגיע עם נגן השוואה שמחליף בין השירים באותה נקודה בדיוק, עם מקורות ועם סטטוס ברור: עיבוד מוצהר, דגימה, פסק דין, הסדר, אזכור בתקשורת או הצעת קהילה.</p>
  <h2>מה אנחנו לא</h2>
  <ul><li>אנחנו לא בית משפט ולא קובעים שמישהו העתיק.</li><li>אנחנו לא מאחסנים מוזיקה. כל השמעה היא בנגן הרשמי של YouTube, ובעלי הזכויות מקבלים את הצפיות.</li><li>אנחנו לא מדרגים "הכי מועתק". ההצבעה בודקת רק מה נשמע לאוזן.</li></ul>
  <h2>איך בוחרים זוגות</h2>
  <p>הזוגות הראשונים נאספו מתיקים משפטיים מתועדים, מהסדרים ידועים, מדגימות מוכרות ומכתבות בעיתונות. הצעות מהקהל נבדקות ידנית לפני פרסום. תזמונים שעוד לא נבדקו בהאזנה מסומנים <b>"תזמון מוערך"</b>.</p></article>`;
}
function pageLegal() {
  setTitle('תנאי שימוש ופרטיות');
  main().innerHTML = `<article class="prose"><section class="pair-head"><h1>תנאי שימוש, פרטיות והסרה</h1><p class="muted">טיוטה לשלב הפיתוח. לפני עלייה לאוויר הטקסט ייבדק על ידי עורך/ת דין.</p></section>
  <h2 id="terms">תנאי שימוש</h2>
  <ul><li>האתר מציג השוואות בין שירים לצורך עיון, לימוד וביקורת. הצגת זוג אינה טענה שאחד השירים הועתק.</li>
  <li>המוזיקה מושמעת בנגן המוטמע של YouTube בלבד, בכפוף לתנאי השימוש של YouTube. איננו מורידים, מאחסנים או מפרידים אודיו.</li>
  <li>מי שמגיש זוג או תזמון מצהיר שהתיאור שכתב נכון לפי מיטב ידיעתו, מנוסח בצורה עניינית ואינו פוגע באדם. אנו רשאים לערוך, לדחות או להסיר כל תוכן.</li>
  <li>ההצבעות משקפות התרשמות של גולשים בלבד, ואינן חוות דעת מקצועית.</li></ul>
  <h2 id="privacy">פרטיות</h2>
  <ul><li>אין הרשמה. להצבעה נשמר בדפדפן שלכם מזהה אקראי, ובשרת נשמרת רק טביעה מגובבת (hash) שלו כדי למנוע הצבעה כפולה. כתובת IP לא נשמרת.</li>
  ${API ? `<li>דיווחים והצעות תזמון נשלחים לשרת שלנו אצל Supabase, באיחוד האירופי (פרנקפורט). הם נשמרים שם רק עד שאנחנו מעבירים אותם לטיפול, ואז נמחקים מהשרת.</li>
  <li>כדי למנוע הצפה, השרת שומר לכל שליחה טביעה מגובבת (hash עם מפתח סודי) של כתובת ה־IP, ומוחק אותה אחרי יום. אנחנו לא שומרים את כתובת ה־IP עצמה, אבל לספק האירוח יש יומני גישה משלו.</li>` : `<li>הגבלת הקצב בשרת נעשית בזיכרון בלבד, ומתאפסת כל שעה.</li>`}
  <li>נגני YouTube נטענים רק אחרי שאתם לוחצים "טעינת הנגנים", מהדומיין youtube-nocookie.com. מאותו רגע חלה <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">מדיניות הפרטיות של Google</a>.</li>
  <li>פרטי קשר שתשאירו בטופס פנייה ישמשו רק כדי לחזור אליכם, ויימחקו בתום הטיפול. לבקשות עיון או מחיקה: דרך טופס הפנייה שלמטה.</li>
  <li>העדפות תצוגה, הסכמה לנגנים וניקוד המשחק נשמרים רק בדפדפן שלכם (localStorage).</li></ul>
  <h2 id="takedown">בקשת הסרה ותיקון</h2>
  <p>בעלי זכויות, יוצרים או כל מי שנפגע מתוכן באתר יכולים לבקש הסרה או תיקון. אנחנו מתחייבים לבחון כל בקשה, ובמקרים של טענה לפגיעה להסתיר את התוכן כבר בזמן הבדיקה.</p>
  <div class="panel"><div data-reportbox></div></div></article>`;
  openReport(null, 'takedown');
  if (location.hash) setTimeout(() => document.getElementById(location.hash.slice(1))?.scrollIntoView(), 50);
}
function pageA11y() {
  setTitle('הצהרת נגישות');
  main().innerHTML = `<article class="prose"><section class="pair-head"><h1>הצהרת נגישות</h1><p class="muted">עודכן: דצמבר 2026 · טיוטה לשלב הפיתוח</p></section>
  <p>האתר נבנה במטרה לעמוד בדרישות תקנות שוויון זכויות לאנשים עם מוגבלות (התאמות נגישות לשירות), התשע"ג-2013, ובתקן הישראלי ת"י 5568, המבוסס על הנחיות WCAG ברמה AA.</p>
  <h2>מה עשינו</h2>
  <ul><li>ניווט מלא במקלדת: קישור "דילוג לתוכן", סדר פוקוס הגיוני ומסגרת פוקוס בולטת.</li>
  <li>נגן ההשוואה נשלט במקלדת: <kbd>רווח</kbd> נגינה, <kbd>X</kbd> החלפה, <kbd>1</kbd>/<kbd>2</kbd> בחירה, <kbd>L</kbd> לולאה, ובציר הזמן חצים.</li>
  <li>הכרזות לקוראי מסך (aria-live) על מה שמתנגן כרגע ועל תוצאות פעולות.</li>
  <li>לכל זוג יש תיאור טקסטואלי של הדמיון, גם בשביל מי שאינו שומע.</li>
  <li>אין הפעלה אוטומטית של שמע. יש מצב כהה ומצב בהיר, ניגודיות AA, ותמיכה ב"הפחתת תנועה".</li>
  <li>הצבעים (טורקיז לשיר המוקדם, ורוד למאוחר) תמיד מלווים בטקסט, ולא משמשים לבדם כאמצעי זיהוי.</li></ul>
  <h2>מגבלות ידועות</h2>
  <ul><li>הנגן עצמו שייך ל־YouTube, ונגישותו בהתאם ל־YouTube. כתוביות זמינות שם כשהן קיימות.</li>
  <li>במכשירי iOS אי אפשר להשמיע שני נגנים במקביל, ולכן ההחלפה שם קופצת לאותה נקודה בשיר השני.</li></ul>
  <h2>רכז/ת נגישות</h2>
  <p>נתקלתם בבעיה? פנו אלינו דרך <a href="/legal#takedown" data-link>טופס הפנייה</a> ונחזור אליכם. (לפני עלייה לאוויר יתווספו כאן שם, טלפון ודוא"ל של רכז/ת הנגישות, כנדרש בתקנות.)</p></article>`;
}
function pageNotFound() { setTitle('לא נמצא'); main().innerHTML = '<div class="empty" style="margin-top:40px"><h1>לא מצאנו את זה</h1><a class="btn primary" href="/" data-link>לעמוד הבית</a></div>'; }

// ================================================================
//  ניתוב
// ================================================================
function route() {
  if (current) { current.destroy(); current = null; }
  const p = location.pathname.replace(/\/+$/, '') || '/';
  $$('.top nav a').forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === p) || a.removeAttribute('aria-current'));
  $$('.top nav a').forEach(a => { if (a.getAttribute('href') === p) a.setAttribute('aria-current', 'page'); });
  let m;
  if (p === '/') pageHome();
  else if (p === '/explore') pageExplore();
  else if ((m = p.match(/^\/pair\/([\w-]+)$/))) pagePair(m[1]);
  else if (p === '/random') {
    const seen = store.get('seen', []);
    const pool = S.data.pairs.filter(x => !seen.includes(x.id));
    const pick = (pool.length ? pool : S.data.pairs)[Math.floor(Math.random() * (pool.length || S.data.pairs.length))];
    history.replaceState({}, '', '/pair/' + pick.id); return route();
  }
  else if (p === '/submit') pageSubmit();
  else if (p === '/game') pageGame();
  else if (p === '/about') pageAbout();
  else if (p === '/legal') pageLegal();
  else if (p === '/a11y') pageA11y();
  else pageNotFound();
}
document.addEventListener('click', e => {
  const a = e.target.closest('a[data-link]'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey || a.target) return;
  const u = new URL(a.href); if (u.origin !== location.origin) return;
  e.preventDefault();
  if (u.pathname === location.pathname && u.search === location.search) { if (u.hash) document.getElementById(u.hash.slice(1))?.scrollIntoView(); return; }
  history.pushState({}, '', u.pathname + u.search + u.hash);
  route(); window.scrollTo(0, 0); $('#main').focus({ preventScroll: true });
});
window.addEventListener('popstate', route);

// ---------- ערכת נושא ----------
const applyTheme = t => {
  if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  const light = t ? t === 'light' : matchMedia('(prefers-color-scheme: light)').matches;
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = light ? '#f6f5f2' : '#0b0d14';
};
applyTheme(store.get('theme', null));
const themeBtn = $('#themeBtn');
if (themeBtn) themeBtn.onclick = () => {
  const now = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  const next = now === 'dark' ? 'light' : 'dark'; applyTheme(next); store.set('theme', next); live(next === 'dark' ? 'מצב כהה' : 'מצב בהיר');
};

// ---------- חשיפה לעמוד הניהול ----------
window.SF = { S, api, Compare, load, esc, fmt, STATUS, DIMS, store, toast, setCurrent: c => current = c, getCurrent: () => current };

// אפליקציה: רישום service worker (רק בדפדפן שתומך, ולא בעמוד הניהול)
if ('serviceWorker' in navigator && document.body.dataset.page !== 'admin') addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));

if (document.body.dataset.page !== 'admin') {
  main().innerHTML = '<p class="loading">טוען…</p>';
  load().then(route).catch(() => main().innerHTML = '<div class="empty" style="margin-top:40px">לא הצלחנו לטעון את הנתונים. רעננו את הדף.</div>');
}
})();
