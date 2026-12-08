// Date + formatting helpers shared by the main process (require) and the windows (<script>).
// Days are stored as local "YYYY-MM-DD" strings; times as epoch milliseconds.
(function (root) {
  const pad = (n) => String(n).padStart(2, '0');

  const D = {
    key(date = new Date()) {
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    },
    parse(key) {
      const [y, m, d] = key.split('-').map(Number);
      return new Date(y, m - 1, d);
    },
    today() { return D.key(); },
    add(key, n) {
      const d = D.parse(key);
      d.setDate(d.getDate() + n);
      return D.key(d);
    },
    label(key) {
      const t = D.today();
      if (key === t) return 'Today';
      if (key === D.add(t, 1)) return 'Tomorrow';
      if (key === D.add(t, -1)) return 'Yesterday';
      const d = D.parse(key);
      const opts = { weekday: 'short', month: 'short', day: 'numeric' };
      if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
      return d.toLocaleDateString(undefined, opts);
    },
    /** For mid-sentence use: "today", "tomorrow", "Mon, Dec 8". */
    inline(key) {
      const l = D.label(key);
      return ['Today', 'Tomorrow', 'Yesterday'].includes(l) ? l.toLowerCase() : l;
    },
    time(ms) {
      return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    },
    /** "HH:MM" for <input type=time>. */
    hhmm(ms) {
      const d = new Date(ms);
      return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    },
    /** Day key + "HH:MM" -> epoch ms. */
    combine(key, hhmm) {
      const [h, m] = hhmm.split(':').map(Number);
      const d = D.parse(key);
      d.setHours(h, m, 0, 0);
      return d.getTime();
    },
    nextHour() {
      const h = Math.min(new Date().getHours() + 1, 23);
      return `${pad(h)}:00`;
    },
    /** 25:00 or 1:05:00 */
    clock(seconds) {
      const s = Math.max(0, Math.ceil(seconds));
      if (s >= 3600) return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
      return `${Math.floor(s / 60)}:${pad(s % 60)}`;
    },
    /** 1h 15m, 25m, 0m */
    duration(seconds) {
      const m = Math.floor(seconds / 60);
      if (m >= 60) return m % 60 === 0 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 60)}h ${m % 60}m`;
      return `${m}m`;
    },
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = D;
  else root.Days = D;
})(typeof self !== 'undefined' ? self : this);
