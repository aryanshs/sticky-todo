const {
  app, BrowserWindow, Tray, Menu, ipcMain, Notification, nativeImage, nativeTheme, screen, shell,
} = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { randomUUID } = require('crypto');
const Store = require('./store');
const StudyTimer = require('./timer');
const Sync = require('./sync');
const D = require('../shared/days');

const APP_ID = 'io.github.stickytodo.app';
const isLinux = process.platform === 'linux';
const isMac = process.platform === 'darwin';
const asset = (...p) => path.join(__dirname, '..', '..', 'assets', ...p);
const page = (name) => path.join(__dirname, '..', 'renderer', name);

// Dev/testing: STICKY_DATA_DIR uses a separate data folder; STICKY_SNAPSHOT saves screenshots and quits.
if (process.env.STICKY_DATA_DIR) app.setPath('userData', process.env.STICKY_DATA_DIR);

if (!app.requestSingleInstanceLock()) app.quit();
app.setAppUserModelId(APP_ID); // needed for notifications on Windows

let store;
let timer;
let sync = null;
let sticky = null;
let logWin = null;
let tray = null;
let quitting = false;

const paper = () => (nativeTheme.shouldUseDarkColors ? '#2A2822' : '#FEF6C9');

// ---------------------------------------------------------------- state sync

function windows() {
  return [sticky, logWin].filter((w) => w && !w.isDestroyed());
}

function send(channel, payload) {
  for (const w of windows()) w.webContents.send(channel, payload);
}

/** Save and push the full data to every window. */
function publish() {
  store.save();
  send('state', store.data);
  send('timer', timer.snapshot());
}

// ---------------------------------------------------------------- actions (called from windows)

const findTask = (id) => store.data.tasks.find((t) => t.id === id);

const actions = {
  getState: () => ({ data: store.data, timer: timer.snapshot(), platform: process.platform, sync: sync ? sync.status() : null }),

  addTask({ title, day, time }) {
    title = (title || '').trim();
    if (!title) return;
    store.data.tasks.push({
      id: randomUUID(), title, day, done: false,
      reminder: time ? D.combine(day, time) : null, createdAt: Date.now(),
    });
  },
  toggleTask(id) {
    const t = findTask(id);
    if (t) t.done = !t.done;
  },
  renameTask({ id, title }) {
    title = (title || '').trim();
    if (!title) return actions.deleteTask(id);
    const t = findTask(id);
    if (t) t.title = title;
  },
  deleteTask(id) {
    store.data.tasks = store.data.tasks.filter((t) => t.id !== id);
  },
  setReminder({ id, time }) {
    const t = findTask(id);
    if (!t) return;
    t.reminder = time ? D.combine(t.day, time) : null;
    notified.delete(id);
  },
  moveTask({ id, day }) {
    const t = findTask(id);
    if (!t) return;
    if (t.reminder) t.reminder = D.combine(day, D.hhmm(t.reminder));
    t.day = day;
    notified.delete(id);
  },
  clearDone(day) {
    store.data.tasks = store.data.tasks.filter((t) => !(t.done && t.day === day));
  },
  taskMenu(id) { showTaskMenu(id); },

  setNotes(text) { store.data.notes = text; },

  setSetting({ key, value }) {
    store.data.settings[key] = value;
    if (key === 'floatOnTop' && sticky) sticky.setAlwaysOnTop(!!value, 'floating');
    if (key === 'openAtLogin') setOpenAtLogin(!!value);
    updateTrayMenu();
  },

  addSubject(name) {
    name = (name || '').trim();
    if (!name) return null;
    const existing = store.data.subjects.find((s) => s.name.toLowerCase() === name.toLowerCase());
    if (existing) return existing;
    const colorIndex = store.data.subjects.reduce((m, s) => Math.max(m, s.colorIndex), -1) + 1;
    const subject = { id: randomUUID(), name, colorIndex };
    store.data.subjects.push(subject);
    return subject;
  },

  timer({ cmd, arg }) { timer.command(cmd, arg); },

  async setSessionNote({ id, note }) {
    const s = store.data.sessions.find((x) => x.id === id);
    if (s) s.note = (note || '').trim();
    if (timer.justFinished && timer.justFinished.id === id) timer.justFinished.note = s ? s.note : '';
    if (sync && sync.enabled) sync.patchNote(id, s ? s.note : '').then(() => sync.schedulePush(0)).catch(() => sync.schedulePush(5000));
  },
  async deleteSession(id) {
    store.data.sessions = store.data.sessions.filter((s) => s.id !== id);
    if (sync && sync.enabled) sync.deleteRemote(id).catch(() => {});
  },
  logManual({ subjectId, day, time, minutes, note }) {
    const start = D.combine(day, time);
    store.data.sessions.push({
      id: randomUUID(), subjectId: subjectId || null, start, end: start + minutes * 60000,
      seconds: minutes * 60, note: (note || '').trim(), completed: true, taskTitle: null,
    });
    if (sync) sync.schedulePush();
  },

  openLog() { openLog(); },
  hideSticky() { hideSticky(); },

  // Study Tracker backend sync
  syncStatus() { return sync ? sync.status() : { connected: false }; },
  async syncNow() {
    if (!sync) return { ok: false, error: 'no_sync' };
    const r = await sync.sync();
    publish();
    return r;
  },
  async syncConnect(arg) {
    if (!sync) throw new Error('no_sync');
    const info = await sync.connect(arg || {});
    const r = await sync.sync();
    publish();
    return { ok: true, config: info, sync: r, status: sync.status() };
  },
  async syncLogout() {
    if (!sync) return { ok: true };
    sync.disconnect();
    publish();
    return { ok: true, status: sync.status() };
  },
  async syncOpenDashboard() {
    if (!sync) return { ok: false };
    await shell.openExternal(sync.status().dashboardUrl);
    return { ok: true };
  },
};

ipcMain.handle('act', async (_e, name, arg) => {
  const fn = actions[name];
  if (!fn) return null;
  try {
    const result = await fn(arg);
    if (name !== 'getState') publish();
    return result;
  } catch (e) {
    return { error: e.message || String(e), status: e.status || null };
  }
});

// ---------------------------------------------------------------- task context menu

function showTaskMenu(id) {
  const t = findTask(id);
  if (!t || !sticky) return;
  const today = D.today();
  const run = (name, arg) => () => { actions[name](arg); publish(); };
  const template = [
    { label: 'Edit', click: () => sticky.webContents.send('edit-task', id) },
    { label: t.done ? 'Mark as not done' : 'Mark as done', click: run('toggleTask', id) },
    { label: t.reminder ? 'Change reminder…' : 'Set reminder…', click: () => sticky.webContents.send('reminder-task', id) },
    ...(t.reminder ? [{ label: 'Remove reminder', click: run('setReminder', { id, time: null }) }] : []),
    { type: 'separator' },
    ...(t.day !== today ? [{ label: 'Move to today', click: run('moveTask', { id, day: today }) }] : []),
    { label: 'Move to tomorrow', click: run('moveTask', { id, day: D.add(today, 1) }) },
    { label: 'Move to next day', click: run('moveTask', { id, day: D.add(t.day, 1) }) },
    { type: 'separator' },
    { label: 'Delete', click: run('deleteTask', id) },
  ];
  Menu.buildFromTemplate(template).popup({ window: sticky });
}

// ---------------------------------------------------------------- reminders + notifications

const notified = new Set();
let lastCheck = Date.now();

function checkReminders() {
  const now = Date.now();
  for (const t of store.data.tasks) {
    if (!t.done && t.reminder && t.reminder > lastCheck && t.reminder <= now && !notified.has(t.id)) {
      notified.add(t.id);
      notify('Sticky Todo', t.title, 'reminder');
    }
  }
  lastCheck = now;
}

/** System notification + a chime played by the app itself (so you hear it even in Do Not Disturb). */
function notify(title, body, chime) {
  if (Notification.isSupported()) {
    const n = new Notification({ title, body, icon: asset('icon.png'), silent: true });
    n.on('click', showSticky);
    n.show();
  }
  if (sticky && !sticky.isDestroyed()) sticky.webContents.send('chime', chime);
}

// ---------------------------------------------------------------- open at login

function linuxAutostartFile() {
  return path.join(os.homedir(), '.config', 'autostart', 'sticky-todo.desktop');
}

function setOpenAtLogin(on) {
  store.data.settings.openAtLogin = on;
  if (isLinux) {
    const file = linuxAutostartFile();
    if (on) {
      const exec = process.env.APPIMAGE || process.execPath;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, [
        '[Desktop Entry]', 'Type=Application', 'Name=Sticky Todo',
        `Exec="${exec}"`, `Icon=sticky-todo`, 'X-GNOME-Autostart-enabled=true', '',
      ].join('\n'));
    } else {
      fs.rmSync(file, { force: true });
    }
  } else {
    app.setLoginItemSettings({ openAtLogin: on });
  }
}

// ---------------------------------------------------------------- windows

function onScreen(bounds) {
  if (!bounds) return false;
  return screen.getAllDisplays().some(({ workArea: a }) =>
    bounds.x < a.x + a.width - 40 && bounds.x + bounds.width > a.x + 40 &&
    bounds.y < a.y + a.height - 40 && bounds.y + bounds.height > a.y);
}

function createSticky() {
  const s = store.data.settings;
  const b = onScreen(s.bounds) ? s.bounds : null;
  sticky = new BrowserWindow({
    width: b ? b.width : 330,
    height: b ? b.height : 540,
    x: b ? b.x : undefined,
    y: b ? b.y : undefined,
    minWidth: 300,
    minHeight: 360,
    frame: false,
    show: false,
    title: 'Sticky Todo',
    icon: asset('icon.png'),
    backgroundColor: paper(),
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      backgroundThrottling: false, // timer + chimes keep working while hidden
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  if (s.floatOnTop) sticky.setAlwaysOnTop(true, 'floating');
  sticky.loadFile(page('sticky.html'));
  sticky.once('ready-to-show', () => sticky.show());

  let t;
  const saveBounds = () => {
    clearTimeout(t);
    t = setTimeout(() => { s.bounds = sticky.getBounds(); store.save(); }, 400);
  };
  sticky.on('move', saveBounds);
  sticky.on('resize', saveBounds);
  sticky.on('close', (e) => {
    if (!quitting) { e.preventDefault(); hideSticky(); }
  });
  sticky.on('show', updateTrayMenu);
  sticky.on('hide', updateTrayMenu);
}

function showSticky() {
  if (!sticky) return;
  if (sticky.isMinimized()) sticky.restore();
  sticky.show();
  sticky.focus();
}

function hideSticky() {
  // Many Linux desktops (e.g. stock GNOME) don't show tray icons, so minimise
  // to the taskbar there instead of hiding completely.
  if (isLinux) sticky.minimize();
  else sticky.hide();
}

function toggleSticky() {
  if (sticky.isVisible() && !sticky.isMinimized() && sticky.isFocused()) hideSticky();
  else showSticky();
}

function openLog() {
  if (logWin && !logWin.isDestroyed()) { logWin.show(); logWin.focus(); return; }
  logWin = new BrowserWindow({
    width: 900,
    height: 720,
    minWidth: 820,
    minHeight: 600,
    title: 'Study Log',
    icon: asset('icon.png'),
    backgroundColor: paper(),
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, '..', 'preload.js') },
  });
  logWin.setMenu(null);
  logWin.loadFile(page('log.html'));
  logWin.on('closed', () => { logWin = null; });
}

// ---------------------------------------------------------------- tray

let lastTooltip = '';

function trayImage() {
  const img = nativeImage.createFromPath(asset('tray.png'));
  img.addRepresentation({ scaleFactor: 2, buffer: fs.readFileSync(asset('tray@2x.png')) });
  return isMac ? img.resize({ width: 18, height: 18 }) : img;
}

function createTray() {
  tray = new Tray(trayImage());
  tray.setToolTip('Sticky Todo');
  tray.on('click', toggleSticky);
  updateTrayMenu();
}

function updateTrayMenu() {
  if (!tray || !sticky) return;
  const t = timer.snapshot();
  const phaseName = { focus: 'Focus', shortBreak: 'Break', longBreak: 'Long Break' }[t.phase];
  const timerLabel = t.state === 'running' ? `Pause ${phaseName} Timer`
    : t.state === 'paused' ? `Resume ${phaseName} Timer` : `Start ${phaseName} Timer`;
  const s = store.data.settings;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: sticky.isVisible() && !sticky.isMinimized() ? 'Hide Sticky' : 'Show Sticky',
      click: () => (sticky.isVisible() && !sticky.isMinimized() ? hideSticky() : showSticky()) },
    { type: 'separator' },
    { label: timerLabel, click: () => timer.command('toggle') },
    { label: 'Study Log…', click: openLog },
    { type: 'separator' },
    { label: 'Keep Above Other Windows', type: 'checkbox', checked: !!s.floatOnTop,
      click: (item) => { actions.setSetting({ key: 'floatOnTop', value: item.checked }); publish(); } },
    { label: 'Open at Login', type: 'checkbox', checked: !!s.openAtLogin,
      click: (item) => { actions.setSetting({ key: 'openAtLogin', value: item.checked }); publish(); } },
    { type: 'separator' },
    { label: 'Quit Sticky Todo', click: () => { quitting = true; app.quit(); } },
  ]));
}

function updateTrayTooltip() {
  if (!tray) return;
  const t = timer.snapshot();
  const text = t.state === 'idle' ? 'Sticky Todo'
    : `${t.phase === 'focus' ? 'Focus' : 'Break'} ${t.state === 'paused' ? '(paused) ' : ''}${D.clock(t.timeLeft)}`;
  if (text !== lastTooltip) {
    lastTooltip = text;
    tray.setToolTip(text);
    if (isMac) tray.setTitle(t.state === 'idle' ? '' : ` ${D.clock(t.timeLeft)}`);
  }
}

// ---------------------------------------------------------------- app lifecycle

app.whenReady().then(() => {
  store = new Store(app.getPath('userData'));
  timer = new StudyTimer(store);
  sync = new Sync(store, { onChange: () => publish() });

  timer.on('tick', () => { send('timer', timer.snapshot()); updateTrayTooltip(); });
  timer.on('change', () => { publish(); updateTrayMenu(); updateTrayTooltip(); });
  timer.on('phaseEnd', ({ finished, next, nextMinutes }) => {
    if (finished === 'focus') {
      notify('Focus session done', `Nice work! Time for a ${next === 'longBreak' ? 'long ' : ''}break (${nextMinutes} min).`, 'focusEnd');
    } else {
      notify("Break's over", `Ready for another ${store.data.settings.focusMinutes}-minute focus session?`, 'breakEnd');
    }
  });
  timer.on('logged', () => { if (sync) sync.schedulePush(); });

  // Turn on "Open at Login" the first time the installed app runs.
  if (app.isPackaged && store.data.settings.openAtLogin === undefined) setOpenAtLogin(true);

  if (!isMac) Menu.setApplicationMenu(null);
  createSticky();
  createTray();
  setInterval(checkReminders, 5000);

  if (process.env.STICKY_SNAPSHOT) snapshot(process.env.STICKY_SNAPSHOT);

  nativeTheme.on('updated', () => {
    for (const w of windows()) w.setBackgroundColor(paper());
  });
});

app.on('second-instance', showSticky);
app.on('before-quit', () => { quitting = true; if (store) store.saveNow(); });
app.on('window-all-closed', () => { /* keep running in the tray */ });
app.on('activate', showSticky);

// ---------------------------------------------------------------- dev: screenshots for testing
async function snapshot(dir) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = async (win, name) => {
    fs.writeFileSync(path.join(dir, `${name}.png`), (await win.webContents.capturePage()).toPNG());
  };
  await wait(1500);
  for (const t of ['tasks', 'study', 'notes']) {
    await sticky.webContents.executeJavaScript(`setTab('${t}', false)`);
    await wait(300);
    await shot(sticky, `sticky-${t}`);
  }
  await sticky.webContents.executeJavaScript(`$('#settingsPanel').classList.remove('hidden'); setTab('study', false)`);
  await wait(300);
  await shot(sticky, 'sticky-settings');
  openLog();
  await wait(1500);
  await shot(logWin, 'log');
  quitting = true;
  app.quit();
}
