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
  const r = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'שגיאה'), { status: r.status, body: j });
  return j;
}
async function load() {
  const ids = Object.keys(voted()).join(',');
  S.data = await api('/api/data?voted=' + encodeURIComponent(ids));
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
          ${consented() ? '' : `<div class="consent" style="background-image:url(https://i.ytimg.com/vi/${s.yt}/hqdefault.jpg)">
            <div><button class="btn primary" data-consent>${ICON.play} טעינת הנגנים</button>
            <p>ההשמעה מתבצעת בנגן של YouTube (<bdi dir="ltr">youtube-nocookie</bdi>). בלחיצה ייטען תוכן מ־YouTube, שעשוי לשמור עוגיות. <a href="/legal#privacy" data-link style="color:#fff">פרטים</a></p></div></div>`}
        </div>
        <div class="tl" role="slider" tabindex="0" aria-label="מיקום בתוך הקטע הדומה, ${this.label(side)}" aria-valuemin="0" aria-valuemax="${Math.round(seg.end - seg.start)}" aria-valuenow="0" data-tl="${side}"><div class="bars" aria-hidden="true">${BARS}</div></div>
        <div class="tl-meta"><span class="num" dir="ltr" data-cur="${side}">${fmt(seg.start)}</span><span>הקטע הדומה: <span class="num" dir="ltr" data-range="${side}">${fmt(seg.start)}–${fmt(seg.end)}</span></span></div>
        <div class="deck-actions">
          <button class="btn ${side}" data-solo="${side}">${ICON.play} רק ${this.label(side)}</button>
          ${this.cfg.editable ? `<button class="btn ghost" data-mark="${side}:start">סמנו התחלה כאן</button><button class="btn ghost" data-mark="${side}:end">סמנו סוף כאן</button>` : ''}
        </div>
      </section>`;
    };
    this.uid = Math.random().toString(36).slice(2, 8);
    const order = this.cfg.swap ? ['b', 'a'] : ['a', 'b'];
    const mixOK = this.dual && S.flags.crossfade;
    this.root.innerHTML = `<div class="compare">
      <div class="decks">${deck(order[0])}${deck(order[1])}</div>
      <div class="console">
        <div class="modes" role="group" aria-label="מצב השוואה">
          <button data-mode="ab" aria-pressed="true">החלפה A/B</button>
          <button data-mode="seq" aria-pressed="false">ברצף</button>
          ${mixOK ? '<button data-mode="mix" aria-pressed="false">מיקסר</button>' : ''}
        </div>
        <div class="switch">
          <button class="bigplay" data-play aria-label="נגינה">${ICON.play}</button>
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
        <p class="kbd">מקלדת: <kbd>רווח</kbd> נגינה/עצירה · <kbd>X</kbd> החלפה · <kbd>1</kbd>/<kbd>2</kbd> בחירה · <kbd>L</kbd> לולאה ${this.dual ? '' : '<br>בכל החלפה השיר הנוכחי נעצר והשני מתחיל מאותה נקודה בקטע.'}</p>
      </div>
    </div>`;
    this.wire();
  }
  wire() {
    const r = this.root;
    $$('[data-consent]', r).forEach(b => b.onclick = () => { store.set('consent', true); $$('.consent').forEach(c => c.remove()); window.dispatchEvent(new Event('sf-consent')); });
    this._onConsent = () => { $$('.consent', r).forEach(c => c.remove()); this.mount(); };
    window.addEventListener('sf-consent', this._onConsent);
    $('[data-play]', r).onclick = () => this.playing ? this.pause() : this.play();
    $$('[data-to]', r).forEach(b => b.onclick = () => this.switchTo(b.dataset.to, true));
    $$('[data-mode]', r).forEach(b => b.onclick = () => this.setMode(b.dataset.mode));
    $$('[data-solo]', r).forEach(b => b.onclick = () => { this.setMode('ab'); this.active = b.dataset.solo; this.play(true); });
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
  updateRange(side) { const s = this.segs[side]; const el = $(`[data-range="${side}"]`, this.root); if (el) el.textContent = `${fmt(s.start)}–${fmt(s.end)}`; }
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
          },
          onError: e => this.fail(side, e.data),
        },
      });
    }
    this.tick = setInterval(() => this.loopTick(), 150);
  }
  fail(side, code) {
    this.failed[side] = true;
    const fr = $(`.d${side} .frame`, this.root); if (!fr) return;
    const msg = code === 101 || code === 150 || code === 153 ? 'בעל הזכויות לא מאפשר להטמיע את הסרטון הזה.' : 'הסרטון לא זמין כרגע.';
    fr.insertAdjacentHTML('beforeend', `<div class="unavailable"><div>${msg}<br><a href="https://www.youtube.com/watch?v=${this.songs[side].yt}&t=${Math.floor(this.segs[side].start)}s" target="_blank" rel="noopener">לצפייה ב־YouTube ↗</a></div></div>`);
  }
  async whenReady() {
    if (!consented()) { store.set('consent', true); window.dispatchEvent(new Event('sf-consent')); }
    await this.mount();
    for (let i = 0; i < 60 && !(this.ready.a || this.failed.a) || !(this.ready.b || this.failed.b); i++) { await new Promise(r => setTimeout(r, 100)); if (i > 58) break; }
  }
  offset(side) { const p = this.players[side]; if (!p || !this.ready[side]) return 0; return Math.max(0, p.getCurrentTime() - this.segs[side].start); }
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
    this.markDecks();
    live(`מתנגן: ${this.mode === 'mix' ? 'שני השירים יחד' : this.label(this.active)}`);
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
    $$('.deck', this.root).forEach(d => d.classList.toggle('on', this.playing && (this.mode === 'mix' || d.dataset.side === this.active)));
  }
  setPlayBtn() { const b = $('[data-play]', this.root); b.innerHTML = this.playing ? ICON.pause : ICON.play; b.setAttribute('aria-label', this.playing ? 'עצירה' : 'נגינה'); }
  loopTick() {
    if (!document.body.contains(this.root)) return this.destroy();
    for (const side of ['a', 'b']) {
      const p = this.players[side]; if (!p || !this.ready[side] || !p.getCurrentTime) continue;
      const off = this.offset(side), L = this.len(side), f = Math.min(1, off / L);
      const bars = $$(`[data-tl="${side}"] i`, this.root); const n = Math.round(f * bars.length);
      bars.forEach((el, i) => el.classList.toggle('p', i < n));
      const cur = $(`[data-cur="${side}"]`, this.root); if (cur) cur.textContent = fmt(p.getCurrentTime());
      const tl = $(`[data-tl="${side}"]`, this.root); if (tl) tl.setAttribute('aria-valuenow', Math.round(off));
      // מעקב האזנה (לצורך הצבעה)
      const audible = this.playing && p.getPlayerState() === 1 && (this.mode === 'mix' || this.active === side);
      if (audible) { this.heard[side] += 0.15; if (this.cfg.onListen) this.cfg.onListen(this.heard); }
    }
    // שומר: רק מה שאמור להתנגן מתנגן. seekTo על נגן שלא התחיל מפעיל אותו, ולכן עוצרים אותו מיד.
    // נגינה שהתחילה מכפתור הנגן של YouTube עצמו (בלי פקודה שלנו לאחרונה) מאומצת כבחירת המשתמש.
    for (const side of ['a', 'b']) {
      const p = this.players[side]; if (!p || !this.ready[side] || !p.getPlayerState) continue;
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
    </section>
    ${feat ? `<section aria-labelledby="feat-h">
      <div class="section-head"><h2 id="feat-h">זוג נבחר: <span dir="auto">${esc(S.songs[feat.b].title)}</span> מול <span dir="auto">${esc(S.songs[feat.a].title)}</span></h2><a class="btn ghost" href="/pair/${feat.id}" data-link>לעמוד הזוג ←</a></div>
      <div id="featCompare"></div>
      <ol class="steps" aria-label="איך זה עובד" style="margin-top:14px"><li>מנגנים את הקטע הדומה</li><li>מחליפים בין שני השירים באותה נקודה בדיוק</li><li>מצביעים כמה זה נשמע לכם דומה</li></ol>
    </section>` : ''}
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
  const st = { r: q.get('r') || 'all', s: q.get('s') || 'all', text: '' };
  main().innerHTML = `
    <section class="pair-head"><h1>כל הזוגות</h1><p class="muted">${S.data.pairs.length} זוגות. כל זוג מסומן לפי מה שידוע עליו: עיבוד, דגימה, פסק דין, הסדר או אזכור בתקשורת.</p></section>
    <div class="filters" role="group" aria-label="סינון לפי מקור">
      ${[['all', 'הכול'], ['il', 'מהארץ'], ['intl', 'מהעולם']].map(([v, l]) => `<button class="chip" data-r="${v}" aria-pressed="${st.r === v}">${l}</button>`).join('')}
    </div>
    <div class="filters" role="group" aria-label="סינון לפי סטטוס">
      <button class="chip" data-s="all" aria-pressed="${st.s === 'all'}">כל הסטטוסים</button>
      ${Object.entries(STATUS).filter(([k]) => S.data.pairs.some(p => p.status === k)).map(([k, v]) => `<button class="chip" data-s="${k}" aria-pressed="${st.s === k}">${v.label}</button>`).join('')}
      <label class="sr" for="q">חיפוש שיר או אמן</label>
      <input id="q" class="search" type="search" placeholder="חיפוש שיר או אמן…">
    </div>
    <p class="sr" aria-live="polite" id="count"></p>
    <div class="grid" id="list"></div>`;
  const draw = () => {
    const t = st.text.trim().toLowerCase();
    const list = S.data.pairs.filter(p => (st.r === 'all' || p.region === st.r) && (st.s === 'all' || p.status === st.s) &&
      (!t || [S.songs[p.a], S.songs[p.b]].some(s => (s.title + ' ' + s.artist).toLowerCase().includes(t))));
    $('#list').innerHTML = list.length ? list.map(card).join('') : '<div class="empty">לא נמצאו זוגות. נסו סינון אחר.</div>';
    $('#count').textContent = `${list.length} תוצאות`;
  };
  $$('[data-r]').forEach(b => b.onclick = () => { st.r = b.dataset.r; $$('[data-r]').forEach(x => x.setAttribute('aria-pressed', x === b)); draw(); });
  $$('[data-s]').forEach(b => b.onclick = () => { st.s = b.dataset.s; $$('[data-s]').forEach(x => x.setAttribute('aria-pressed', x === b)); draw(); });
  $('#q').oninput = e => { st.text = e.target.value; draw(); };
  draw();
}

function pagePair(id) {
  const p = S.data.pairs.find(x => x.id === id);
  if (!p) return pageNotFound();
  const A = S.songs[p.a], B = S.songs[p.b];
  setTitle(`${B.title} מול ${A.title}`);
  const related = S.data.pairs.filter(x => x.id !== p.id && [x.a, x.b].some(s => s === p.a || s === p.b));
  main().innerHTML = `
    <section class="pair-head">
      <div class="tags">${statusBadge(p)} ${timingBadge(p)} ${p.dims.map(d => `<span class="tag">${esc(DIMS[d] || d)}</span>`).join('')}</div>
      <h1><span class="hb" dir="auto">${esc(B.title)}</span><span class="vs">מול</span><span class="ha" dir="auto">${esc(A.title)}</span></h1>
      <p class="lead muted" style="margin:0">${esc(p.summary)}</p>
    </section>
    <div id="cmp"></div>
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
          </dl>
          ${p.sources?.length ? `<h3 style="margin-top:14px">מקורות</h3><ul class="sources">${p.sources.map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener nofollow">${esc(s.title)} ↗</a></li>`).join('')}</ul>` : ''}
          ${p.creatorNote ? `<h3 style="margin-top:14px">עמדת היוצרים</h3><p>${esc(p.creatorNote)}</p>` : ''}
          <p class="disclaimer">"המוקדם" ו"המאוחר" מציינים רק את סדר היציאה, ולא קובעים מי הושפע ממי. דמיון בין שירים אינו בהכרח העתקה. התוכן כאן מתאר את מה שפורסם ואת מה שאפשר לשמוע, ואינו קובע שמישהו העתיק. יוצרים מוזמנים <a href="#" data-report="creator">להוסיף את עמדתם</a>.</p>
        </section>
        ${related.length ? `<section style="margin-top:24px"><h2>עוד עם אותם שירים</h2><div class="grid">${related.map(card).join('')}</div></section>` : ''}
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
    <button class="btn primary" data-sendfix>שליחת התזמון לבדיקה</button></div>`;
  const segs = { a: { ...p.segA }, b: { ...p.segB } };
  const show = () => $('[data-fixvals]').textContent = `${pairLabels(p)[0]} ${fmt(segs.a.start)}–${fmt(segs.a.end)} · ${pairLabels(p)[1]} ${fmt(segs.b.start)}–${fmt(segs.b.end)}`;
  show();
  const keep = current; const el = $('#cmp');
  mountCompare(el, p, { editable: true, onChange: s => { segs.a = s.a; segs.b = s.b; show(); } });
  if (keep && keep !== current) keep.destroy();
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('[data-sendfix]').onclick = async () => {
    try {
      await api('/api/submissions', { method: 'POST', body: JSON.stringify({ kind: 'timing', pairId: p.id, a: { yt: S.songs[p.a].yt, seg: segs.a }, b: { yt: S.songs[p.b].yt, seg: segs.b } }) });
      box.innerHTML = '<p class="okmsg">תודה! התזמון נשלח לבדיקה.</p>';
    } catch (e) { toast(e.message); }
  };
}

function openReport(p, type) {
  const titles = { error: 'דיווח על טעות', takedown: 'בקשת הסרה', creator: 'עמדת היוצר/ת' };
  const box = $('[data-reportbox]');
  box.innerHTML = `<form class="form" style="margin-top:14px" data-rform>
    <h3>${titles[type]}</h3>
    ${type === 'creator' ? '<p class="muted" style="margin:0">אם אתם יוצרים, מפיקים או מייצגים של אחד השירים, נשמח לפרסם את ההקשר מנקודת המבט שלכם. ההודעה תיבדק ותתווסף לעמוד.</p>' : ''}
    <div class="field"><label for="rm">פרטים</label><textarea id="rm" class="input" required minlength="5"></textarea></div>
    <div class="field"><label for="rc">דרך ליצור קשר (רשות)</label><input id="rc" class="input" autocomplete="email"><span class="hint">משמש רק כדי לחזור אליכם בנוגע לפנייה, ונמחק בסיום הטיפול.</span></div>
    <button class="btn primary">שליחה</button><p data-rmsg></p></form>`;
  $('#rm').focus();
  $('[data-rform]').onsubmit = async e => {
    e.preventDefault();
    try {
      await api('/api/report', { method: 'POST', body: JSON.stringify({ type, pairId: p?.id || '', message: $('#rm').value, contact: $('#rc').value }) });
      box.innerHTML = '<p class="okmsg">התקבל, תודה. נטפל בפנייה בהקדם.</p>';
    } catch (err) { $('[data-rmsg]').innerHTML = `<span class="err">${esc(err.message)}</span>`; }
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
          <div class="field" style="grid-template-columns:1fr 110px;display:grid;gap:8px"><input class="input" data-artist="${s}" placeholder="אמן/ית" aria-label="שם האמן"><input class="input" data-year="${s}" inputmode="numeric" placeholder="שנה" aria-label="שנת יציאה"></div></div>`).join('')}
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
    S.songs['x-a'] = { title: st.a.title, artist: st.a.author, yt: st.a.id, year: $('[data-year="a"]').value };
    S.songs['x-b'] = { title: st.b.title, artist: st.b.author, yt: st.b.id, year: $('[data-year="b"]').value };
    mountCompare($('#subCmp'), fake, { editable: true, onChange: s => { st.segA = s.a; st.segB = s.b; showSegs(); } });
    showSegs();
    $('#subCmp').insertAdjacentHTML('afterbegin', '<p class="muted">נגנו כל שיר, ולחצו "סמנו התחלה כאן" ו"סמנו סוף כאן" ברגעים הדומים.</p>');
  };
  ['a', 'b'].forEach(s => $('#u' + s).onchange = async e => {
    const info = $(`[data-info="${s}"]`); info.textContent = 'בודקים…';
    try { const j = await api('/api/oembed?url=' + encodeURIComponent(e.target.value)); st[s] = j; info.innerHTML = `✓ <span dir="auto">${esc(j.title)}</span> · ${esc(j.author)}`; if (!$(`[data-artist="${s}"]`).value) $(`[data-artist="${s}"]`).value = j.author.replace(/VEVO$| - Topic$/,''); tryMount(); }
    catch (err) { st[s] = null; info.innerHTML = `<span class="err">${esc(err.message)}</span>`; }
  });
  $('#sf').onsubmit = async e => {
    e.preventDefault();
    const msg = $('[data-msg]');
    if (!st.a || !st.b) { msg.innerHTML = '<span class="err">צריך שני קישורי YouTube תקינים</span>'; return; }
    const payload = {
      website: e.target.website.value,
      a: { yt: st.a.id, title: st.a.title, artist: $('[data-artist="a"]').value, year: $('[data-year="a"]').value, seg: st.segA },
      b: { yt: st.b.id, title: st.b.title, artist: $('[data-artist="b"]').value, year: $('[data-year="b"]').value, seg: st.segB },
      dims: $$('#sf .checks input[type=checkbox][value]:checked').map(i => i.value),
      status: $('#sst').value, summary: $('#ssum').value, source: $('#ssrc').value, nick: $('#snick').value, agree: $('#sagree').checked,
    };
    try { await api('/api/submissions', { method: 'POST', body: JSON.stringify(payload) }); main().innerHTML = `<div class="panel" style="margin-top:40px;text-align:center"><h1>תודה! 🎧</h1><p>הזוג נשלח לבדיקה, ואם יאושר הוא יופיע באתר.</p><a class="btn primary" href="/" data-link>חזרה לעמוד הבית</a></div>`; }
    catch (err) { msg.innerHTML = `<span class="err">${esc(err.message)}</span>${err.body?.pairId ? ` <a href="/pair/${err.body.pairId}" data-link>לזוג הקיים</a>` : ''}`; }
  };
}

// ---------- משחק: מה יצא קודם? ----------
function pageGame() {
  setTitle('משחק: מה יצא קודם?');
  if (!S.flags.game) return pageNotFound();
  const score = store.get('game', { ok: 0, total: 0, streak: 0 });
  const pool = S.data.pairs.filter(p => S.songs[p.a].year && S.songs[p.b].year && S.songs[p.a].year !== S.songs[p.b].year);
  const p = pool[Math.floor(Math.random() * pool.length)];
  const swap = Math.random() < 0.5;
  main().innerHTML = `
    <section class="pair-head"><h1>מה יצא קודם?</h1><p class="muted">שני שירים דומים, בלי שמות על המסך. הקשיבו ונחשו איזה מהם יצא קודם. (הנגן עצמו של YouTube, ולפעמים הוא מסגיר את התשובה. נסו לא להציץ 😉)</p>
    <div class="game-score"><span>נכונות: ${score.ok}/${score.total}</span><span>רצף: ${score.streak}</span></div></section>
    <div id="gCmp"></div>
    <div class="panel" style="margin-top:16px;display:grid;gap:12px">
      <div class="choice"><button class="btn a" data-g="1">שיר 1 יצא קודם</button><button class="btn b" data-g="2">שיר 2 יצא קודם</button></div>
      <p class="reveal" data-rev aria-live="polite"></p>
      <div class="btn-row" data-next hidden><button class="btn primary" data-again>זוג הבא</button><a class="btn" href="/pair/${p.id}" data-link>לעמוד הזוג</a></div>
    </div>`;
  // בעיני המשחק: "שיר 1" הוא צד a בנגן. אם swap, מחליפים את הסדר בנתונים עצמם
  const first = swap ? { a: p.b, b: p.a, segA: p.segB, segB: p.segA } : p;
  current && current.destroy();
  current = new Compare($('#gCmp'), { songA: S.songs[first.a], songB: S.songs[first.b], segA: first.segA, segB: first.segB, neutral: true });
  $$('.deck.da').forEach(d => { d.style.setProperty('--c', 'var(--ink2)'); });
  $$('.deck.db').forEach(d => { d.style.setProperty('--c', 'var(--ink2)'); });
  $$('[data-g]').forEach(b => b.onclick = () => {
    const y1 = S.songs[first.a].year, y2 = S.songs[first.b].year;
    const right = (b.dataset.g === '1') === (y1 < y2);
    score.total++; if (right) { score.ok++; score.streak++; } else score.streak = 0; store.set('game', score);
    const s1 = S.songs[first.a], s2 = S.songs[first.b];
    $('[data-rev]').className = 'reveal ' + (right ? 'good' : 'bad');
    $('[data-rev]').innerHTML = `${right ? 'נכון!' : 'לא הפעם.'} שיר 1: <b dir="auto">${esc(s1.title)}</b> (${y1}) · שיר 2: <b dir="auto">${esc(s2.title)}</b> (${y2})`;
    $$('[data-g]').forEach(x => x.disabled = true); $('[data-next]').hidden = false;
  });
  $('[data-again]').onclick = () => pageGame();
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
  <li>הגבלת הקצב בשרת נעשית בזיכרון בלבד, ומתאפסת כל שעה.</li>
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
const applyTheme = t => { if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; };
applyTheme(store.get('theme', null));
const themeBtn = $('#themeBtn');
if (themeBtn) themeBtn.onclick = () => {
  const now = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  const next = now === 'dark' ? 'light' : 'dark'; applyTheme(next); store.set('theme', next); live(next === 'dark' ? 'מצב כהה' : 'מצב בהיר');
};

// ---------- חשיפה לעמוד הניהול ----------
window.SF = { S, api, Compare, load, esc, fmt, STATUS, DIMS, store, toast, setCurrent: c => current = c, getCurrent: () => current };

if (document.body.dataset.page !== 'admin') {
  main().innerHTML = '<p class="loading">טוען…</p>';
  load().then(route).catch(() => main().innerHTML = '<div class="empty" style="margin-top:40px">לא הצלחנו לטעון את הנתונים. רעננו את הדף.</div>');
}
})();
