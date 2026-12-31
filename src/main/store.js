// Loads and saves everything to <userData>/data.json.
const fs = require('fs');
const path = require('path');

const DEFAULT_SETTINGS = {
  floatOnTop: true,
  tab: 'tasks',
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakEvery: 4,
  autoStartBreaks: true,
  autoStartFocus: false,
  dailyGoalMinutes: 120,
  lastSubjectId: null,
  openAtLogin: undefined, // set on first packaged run
  bounds: null,
  // Study Tracker backend (optional)
  syncServerUrl: '',
  syncKey: '',
  syncDeviceName: 'sticky-todo',
  lastSyncAt: null,
};

class Store {
  constructor(dir) {
    fs.mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, 'data.json');
    this.timer = null;
    this.data = this.load();
  }

  load() {
    let saved = {};
    if (fs.existsSync(this.file)) {
      try {
        saved = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      } catch {
        // Never silently overwrite a file we couldn't read: keep a copy first.
        fs.copyFileSync(this.file, this.file.replace(/\.json$/, `.unreadable-${Date.now()}.json`));
      }
    }
    return {
      tasks: saved.tasks || [],
      notes: saved.notes || '',
      sessions: saved.sessions || [],
      subjects: saved.subjects || [],
      settings: { ...DEFAULT_SETTINGS, ...(saved.settings || {}) },
    };
  }

  /** Debounced save. */
  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.saveNow(), 300);
  }

  saveNow() {
    clearTimeout(this.timer);
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 1));
    fs.renameSync(tmp, this.file); // atomic replace
  }
}

module.exports = Store;
