// Pomodoro timer. Lives in the main process so it keeps running while the window is hidden.
const EventEmitter = require('events');
const { randomUUID } = require('crypto');

class StudyTimer extends EventEmitter {
  constructor(store) {
    super();
    this.store = store;
    this.phase = 'focus'; // focus | shortBreak | longBreak
    this.state = 'idle'; // idle | running | paused
    this.remaining = 0;
    this.cycleCount = 0; // finished focus blocks since the last long break
    this.subjectId = this.settings.lastSubjectId || null;
    this.linkedTaskId = null;
    this.justFinished = null;
    this.endAt = null;
    this.focusStart = null;
    this.focusedBefore = 0;
    this.segmentStart = null;
    this.interval = null;
  }

  get settings() { return this.store.data.settings; }

  length(phase) {
    const m = { focus: this.settings.focusMinutes, shortBreak: this.settings.shortBreakMinutes,
      longBreak: this.settings.longBreakMinutes }[phase];
    return m * 60;
  }

  get total() { return this.length(this.phase); }
  get timeLeft() { return this.state === 'idle' ? this.total : this.remaining; }

  focusedSoFar() {
    const running = this.state === 'running' && this.segmentStart ? (Date.now() - this.segmentStart) / 1000 : 0;
    return Math.min(this.focusedBefore + running, this.length('focus'));
  }

  snapshot() {
    const total = this.total;
    return {
      phase: this.phase,
      state: this.state,
      timeLeft: this.timeLeft,
      total,
      progress: total ? Math.min(1, Math.max(0, 1 - this.timeLeft / total)) : 0,
      cycleCount: this.cycleCount,
      longBreakEvery: this.settings.longBreakEvery,
      subjectId: this.subjectId,
      linkedTaskId: this.linkedTaskId,
      justFinished: this.justFinished,
    };
  }

  // ---- controls ----

  command(cmd, arg) {
    switch (cmd) {
      case 'toggle': this.state === 'running' ? this.pause() : this.start(); break;
      case 'start': this.start(); break;
      case 'pause': this.pause(); break;
      case 'stop': this.stop(); break;
      case 'skip': this.skip(); break;
      case 'select': if (this.state === 'idle') this.phase = arg; break;
      case 'subject':
        this.subjectId = arg || null;
        this.settings.lastSubjectId = this.subjectId;
        break;
      case 'task': this.linkedTaskId = arg || null; break;
      case 'dismiss': this.justFinished = null; break;
    }
    this.changed();
  }

  start() {
    if (this.state === 'running') return;
    if (this.state === 'idle') {
      this.remaining = this.total;
      if (this.phase === 'focus') { this.focusStart = Date.now(); this.focusedBefore = 0; }
      this.justFinished = null;
    }
    this.endAt = Date.now() + this.remaining * 1000;
    this.segmentStart = Date.now();
    this.state = 'running';
    clearInterval(this.interval);
    this.interval = setInterval(() => this.tick(), 250);
  }

  pause() {
    if (this.state !== 'running') return;
    this.remaining = Math.max(0, (this.endAt - Date.now()) / 1000);
    this.focusedBefore = this.focusedSoFar();
    this.segmentStart = null;
    this.state = 'paused';
    clearInterval(this.interval);
  }

  /** Ends the block; a focus block of at least a minute is logged as "stopped early". */
  stop() {
    if (this.phase === 'focus') this.logFocus(false);
    this.resetBlock();
  }

  skip() {
    if (this.phase === 'focus') this.logFocus(false);
    this.advance();
  }

  // ---- internals ----

  resetBlock() {
    clearInterval(this.interval);
    this.state = 'idle';
    this.endAt = null;
    this.segmentStart = null;
    this.focusStart = null;
    this.focusedBefore = 0;
    this.remaining = this.total;
  }

  advance() {
    if (this.phase === 'focus') {
      const every = Math.max(1, this.settings.longBreakEvery);
      this.phase = this.cycleCount > 0 && this.cycleCount % every === 0 ? 'longBreak' : 'shortBreak';
    } else {
      if (this.phase === 'longBreak') this.cycleCount = 0;
      this.phase = 'focus';
    }
    this.resetBlock();
  }

  tick() {
    if (this.state !== 'running') return;
    this.remaining = Math.max(0, (this.endAt - Date.now()) / 1000);
    if (this.remaining <= 0) this.finish();
    else this.emit('tick');
  }

  finish() {
    const finished = this.phase;
    if (finished === 'focus') {
      this.focusedBefore = this.focusedSoFar();
      this.segmentStart = null;
      this.logFocus(true);
      this.cycleCount += 1;
    }
    this.advance();
    this.emit('phaseEnd', { finished, next: this.phase, nextMinutes: Math.round(this.total / 60) });

    const auto = this.phase === 'focus' ? this.settings.autoStartFocus : this.settings.autoStartBreaks;
    if (auto) this.start();
    this.changed();
  }

  logFocus(completed) {
    const seconds = Math.floor(this.focusedSoFar());
    if (seconds < 60) return;
    const task = this.store.data.tasks.find((t) => t.id === this.linkedTaskId);
    const session = {
      id: randomUUID(),
      subjectId: this.subjectId,
      start: this.focusStart || Date.now() - seconds * 1000,
      end: Date.now(),
      seconds,
      note: '',
      completed,
      taskTitle: task ? task.title : null,
    };
    this.store.data.sessions.push(session);
    this.justFinished = session;
    this.emit('logged');
  }

  changed() { this.emit('change'); }
}

module.exports = StudyTimer;
