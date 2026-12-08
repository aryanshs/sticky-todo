// Helpers shared by the sticky window and the Study Log window.

const $ = (sel, root = document) => root.querySelector(sel);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const svg = (body, extra = '') =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${body}</svg>`;

const ICON = {
  chevL: svg('<path d="M15 18l-6-6 6-6"/>'),
  chevR: svg('<path d="M9 18l6-6-6-6"/>'),
  pin: svg('<path d="M12 17v5"/><path d="M9 3h6l-1 6 4 4v2H6v-2l4-4z"/>'),
  pinFill: svg('<path d="M12 17v5"/><path d="M9 3h6l-1 6 4 4v2H6v-2l4-4z" fill="currentColor"/>'),
  minus: svg('<path d="M5 12h14"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  bell: svg('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'),
  bellFill: svg('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" fill="currentColor"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'),
  trash: svg('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>'),
  circle: svg('<circle cx="12" cy="12" r="9"/>'),
  checkFill: svg('<circle cx="12" cy="12" r="10" fill="currentColor" stroke="none"/><path d="M7.5 12.5l3 3 6-6.5" stroke="var(--paper)" stroke-width="2.4"/>'),
  play: svg('<path d="M7 4.5l12 7.5-12 7.5z" fill="currentColor"/>'),
  pause: svg('<rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor"/><rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor"/>'),
  stop: svg('<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>'),
  skip: svg('<path d="M5 5l10 7-10 7z" fill="currentColor"/><path d="M19 5v14"/>'),
  calendar: svg('<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>'),
  sliders: svg('<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>'),
  link: svg('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'),
  x: svg('<path d="M18 6L6 18M6 6l12 12"/>'),
  flame: svg('<path d="M12 22c4 0 7-3 7-7.5 0-3.5-2.5-6-4-8.5-.5 2-1.5 3.2-3 3.5.3-2.8-.7-5.5-3-7.5-.5 4-5 7-5 12C4 19 7.5 22 12 22z" fill="currentColor" stroke="none"/>'),
  seal: svg('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>'),
  clockCheck: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  trophy: svg('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>'),
  hourglass: svg('<path d="M6 2h12M6 22h12M7 2c0 6 10 6 10 10S7 16 7 22M17 2c0 6-10 6-10 10s10 4 10 10"/>'),
};

const PALETTE = ['#ED6B5C', '#5C8FED', '#59B87A', '#A875E6', '#F29E38', '#3DB5BF', '#E873AD', '#9E9470'];
const NO_SUBJECT = '#9A9A9A';
const subjectColor = (s) => (s ? PALETTE[((s.colorIndex % PALETTE.length) + PALETTE.length) % PALETTE.length] : NO_SUBJECT);

// ---- study stats from data ----

const Stats = {
  sessionsOn(data, dayKey) {
    return data.sessions.filter((s) => Days.key(new Date(s.start)) === dayKey).sort((a, b) => a.start - b.start);
  },
  secondsOn(data, dayKey) {
    return Stats.sessionsOn(data, dayKey).reduce((n, s) => n + s.seconds, 0);
  },
  byDay(data) {
    const m = {};
    for (const s of data.sessions) {
      const k = Days.key(new Date(s.start));
      m[k] = (m[k] || 0) + s.seconds;
    }
    return m;
  },
  /** Consecutive study days ending today (or yesterday, before you've started today). */
  streak(data) {
    const days = new Set(data.sessions.map((s) => Days.key(new Date(s.start))));
    let day = days.has(Days.today()) ? Days.today() : Days.add(Days.today(), -1);
    let n = 0;
    while (days.has(day)) { n++; day = Days.add(day, -1); }
    return n;
  },
  subject(data, id) {
    return data.subjects.find((s) => s.id === id) || null;
  },
};

// ---- chime (played by the app itself so it is heard even with notifications muted) ----

const Chime = {
  ctx: null,
  play(kind) {
    try {
      this.ctx = this.ctx || new AudioContext();
      const c = this.ctx;
      if (c.state === 'suspended') c.resume();
      const notes = { focusEnd: [523, 659, 784], breakEnd: [784, 659, 880], reminder: [880, 1175] }[kind] || [660, 880];
      notes.forEach((f, i) => {
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = 'sine';
        o.frequency.value = f;
        const t = c.currentTime + i * 0.18;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
        o.connect(g).connect(c.destination);
        o.start(t);
        o.stop(t + 1.2);
      });
    } catch { /* no audio device */ }
  },
};

/** Builds a "−  value  +" control that changes by exactly one step per click (no auto-repeat). */
function stepControl({ key, label, min, max, step = 1, fmt }) {
  const el = document.createElement('div');
  el.className = 'step-row';
  el.innerHTML = `${label ? `<span class="step-label">${esc(label)}</span>` : ''}
    <button class="step-btn" data-d="-1" type="button" aria-label="Decrease">${ICON.minus}</button>
    <span class="step-value"></span>
    <button class="step-btn" data-d="1" type="button" aria-label="Increase">${ICON.plus}</button>`;
  let value = min;
  let onChange = () => {};
  const valueEl = el.querySelector('.step-value');
  const [dec, inc] = el.querySelectorAll('.step-btn');
  const paint = () => {
    valueEl.textContent = fmt(value);
    dec.disabled = value <= min;
    inc.disabled = value >= max;
  };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('.step-btn');
    if (!b || b.disabled) return;
    const next = Math.floor((value + Number(b.dataset.d) * step) / step) * step;
    value = Math.min(max, Math.max(min, next));
    paint();
    onChange(value, key);
  });
  return {
    el,
    set(v) { value = v; paint(); },
    get() { return value; },
    onChange(fn) { onChange = fn; },
  };
}
