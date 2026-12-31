// Front-end sync for the Study Tracker backend (http://<server>:8099).
// Study sessions pushed from Sticky Todo / Wear OS are stored in Study Tracker's
// SQLite DB and show up immediately in its GitHub-style heatmap.
// Tasks and notes stay local to the desktop app.

const DEFAULT_SERVER = 'http://datascience-box.taild8e2dd.ts.net:8099';
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const noonMs = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0).getTime();
};

class Sync {
  constructor(store, { onChange } = {}) {
    this.store = store;
    this.onChange = onChange || (() => {});
    this.pushTimer = null;
    this.inFlight = null;
  }

  get cfg() { return this.store.data.settings; }
  get enabled() { return !!(this.base() && this.cfg.syncKey); }

  base() {
    return (this.cfg.syncServerUrl || DEFAULT_SERVER).replace(/\/+$/, '');
  }

  async request(path, { method = 'GET', body, auth = true } = {}) {
    const url = this.base() + path;
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (auth && this.cfg.syncKey) headers['X-Study-Key'] = this.cfg.syncKey;
    const res = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
    if (!res.ok || (data && data.ok === false)) {
      const err = new Error((data && data.error) || `HTTP ${res.status}`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  /** Verify the server is reachable and the API key is accepted. */
  async connect({ serverUrl, key, deviceName }) {
    if (serverUrl) this.cfg.syncServerUrl = serverUrl.trim().replace(/\/+$/, '');
    if (key) this.cfg.syncKey = key.trim();
    if (deviceName) this.cfg.syncDeviceName = deviceName.trim();
    const data = await this.request('/api/config');
    this.store.saveNow();
    return data;
  }

  disconnect() {
    this.cfg.syncKey = '';
    this.store.saveNow();
  }

  toRemote(s) {
    const subject = this.store.data.subjects.find((x) => x.id === s.subjectId) || null;
    const mins = Math.max(1, Math.round(Number(s.seconds || 0) / 60));
    return {
      id: s.id,
      subject: subject ? subject.name : (s.subjectName || ''),
      date: dayKey(s.start),
      minutes: mins,
      notes: s.note || '',
      taskTitle: s.taskTitle || '',
      completed: s.completed !== false,
      source: this.cfg.syncDeviceName || 'sticky-todo',
    };
  }

  ensureLocalSubject(name, colorIndex = 0) {
    const clean = (name || '').trim();
    if (!clean) return null;
    let existing = this.store.data.subjects.find((s) => s.name.toLowerCase() === clean.toLowerCase());
    if (existing) return existing;
    const subject = { id: `subject-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name: clean, colorIndex: Number(colorIndex) || 0 };
    this.store.data.subjects.push(subject);
    return subject;
  }

  /** Merge Study Tracker rows into local data (server is authoritative for synced sessions). */
  mergeRemote(sessions) {
    let changed = false;
    for (const r of sessions || []) {
      if (!r || !r.date || !r.minutes) continue;
      const id = r.external_id || `web-${r.id}`;
      const subject = this.ensureLocalSubject(r.subject);
      const noteRaw = String(r.notes || '');
      const isTask = noteRaw.startsWith('Task: ');
      const note = isTask ? '' : noteRaw;
      const taskTitle = isTask ? noteRaw.slice(6) : '';
      const minutes = Math.max(1, Math.round(Number(r.minutes)));
      const local = this.store.data.sessions.find((s) => s.id === id);
      // Preserve the original clock time when date hasn't changed; server only stores the day.
      const start = local && dayKey(local.start) === r.date ? local.start : noonMs(r.date);
      const mapped = {
        id,
        subjectId: subject ? subject.id : null,
        start,
        end: start + minutes * 60000,
        seconds: minutes * 60,
        note,
        completed: true,
        taskTitle,
      };
      if (!local) {
        this.store.data.sessions.push(mapped);
        changed = true;
      } else {
        for (const k of ['subjectId', 'start', 'end', 'seconds', 'note', 'completed', 'taskTitle']) {
          if (local[k] !== mapped[k]) { local[k] = mapped[k]; changed = true; }
        }
      }
    }
    return changed;
  }

  schedulePush(delay = 1500) {
    if (!this.enabled) return;
    clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => { this.sync().catch(() => {}); }, delay);
  }

  async sync() {
    if (!this.enabled) return { ok: false, error: 'not_connected' };
    if (this.inFlight) return this.inFlight;
    this.inFlight = (async () => {
      // Only push sessions created by a client (not web-<id> rows imported from the site).
      const outgoing = this.store.data.sessions
        .filter((s) => !String(s.id).startsWith('web-'))
        .map((s) => this.toRemote(s));
      const data = await this.request('/api/sessions/sync', {
        method: 'POST',
        body: {
          device: this.cfg.syncDeviceName || 'sticky-todo',
          since: this.cfg.lastSyncAt || '',
          sessions: outgoing,
        },
      });
      const changed = this.mergeRemote(data.sessions || []);
      this.cfg.lastSyncAt = data.serverTime || new Date().toISOString();
      if (changed) this.store.saveNow(); else this.store.save();
      if (changed) this.onChange();
      return {
        ok: true,
        upserted: data.upserted || 0,
        pulled: (data.sessions || []).length,
        at: this.cfg.lastSyncAt,
      };
    })();
    try {
      return await this.inFlight;
    } finally {
      this.inFlight = null;
    }
  }

  async deleteRemote(id) {
    if (!this.enabled) return;
    const path = String(id).startsWith('web-')
      ? `/api/sessions/${encodeURIComponent(String(id).slice(4))}`
      : `/api/sessions/by-external/${encodeURIComponent(id)}`;
    try { await this.request(path, { method: 'DELETE' }); }
    catch (e) { if (e.status !== 404) throw e; }
  }

  async patchNote(id, note) {
    if (!this.enabled || String(id).startsWith('web-')) return;
    try {
      await this.request(`/api/sessions/by-external/${encodeURIComponent(id)}`,
        { method: 'PATCH', body: { notes: note } });
    } catch (e) { if (e.status !== 404) throw e; }
  }

  status() {
    return {
      connected: this.enabled,
      serverUrl: this.base(),
      dashboardUrl: this.base(),
      lastSyncAt: this.cfg.lastSyncAt || null,
    };
  }
}

module.exports = Sync;
