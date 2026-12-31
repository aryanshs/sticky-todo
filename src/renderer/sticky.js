// Sticky window: Tasks / Study / Notes tabs.

let S = null;          // saved data (tasks, notes, sessions, subjects, settings)
let T = null;          // timer snapshot
let day = Days.today();
let editingId = null;  // task being renamed
let reminderFor = null; // task whose reminder editor is open
let tab = 'tasks';

const act = (name, arg) => window.api.act(name, arg);

// ---------------------------------------------------------------- boot

act('getState').then(({ data, timer, platform }) => {
  document.body.dataset.platform = platform;
  S = data;
  T = timer;
  setTab(S.settings.tab || 'tasks', false);
  renderAll();
});

window.api.on('state', (d) => { S = d; renderAll(); });
window.api.on('timer', (t) => { T = t; renderTimer(); });
window.api.on('chime', (kind) => Chime.play(kind));
window.api.on('edit-task', (id) => { editingId = id; reminderFor = null; renderTasks(true); });
window.api.on('reminder-task', (id) => { reminderFor = id; editingId = null; renderTasks(true); });

// Static icons
$('#pinBtn').innerHTML = ICON.pin;
$('#hideBtn').innerHTML = ICON.minus;
$('#prevDay').innerHTML = ICON.chevL;
$('#nextDay').innerHTML = ICON.chevR;
$('#plusIcon').innerHTML = ICON.plus;
$('#addBell').innerHTML = ICON.bell;
$('#stopBtn').innerHTML = ICON.stop;
$('#skipBtn').innerHTML = ICON.skip;
$('#linkIcon').innerHTML = ICON.link;
$('#calIcon').innerHTML = ICON.calendar;
$('#settingsBtn').innerHTML = ICON.sliders;

// Roll "today" over at midnight if the app stays open.
let lastToday = Days.today();
setInterval(() => {
  const now = Days.today();
  if (now !== lastToday) {
    if (day === lastToday) day = now;
    lastToday = now;
    if (S) renderAll();
  }
}, 30000);

function renderAll() {
  if (!S) return;
  renderHeader();
  renderTasks();
  renderNotes();
  renderStudy();
  renderTimer();
}

// ---------------------------------------------------------------- header

function setTab(name, save = true) {
  tab = name;
  for (const b of document.querySelectorAll('#tabs button')) b.classList.toggle('on', b.dataset.tab === name);
  for (const t of ['tasks', 'study', 'notes']) $(`#tab-${t}`).classList.toggle('hidden', t !== name);
  if (save) act('setSetting', { key: 'tab', value: name });
  renderTimer();
}

$('#tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-tab]');
  if (b) setTab(b.dataset.tab);
});
$('#timerPill').addEventListener('click', () => setTab('study'));
$('#hideBtn').addEventListener('click', () => act('hideSticky'));
$('#pinBtn').addEventListener('click', () => act('setSetting', { key: 'floatOnTop', value: !S.settings.floatOnTop }));

function renderHeader() {
  const on = !!S.settings.floatOnTop;
  const pin = $('#pinBtn');
  pin.innerHTML = on ? ICON.pinFill : ICON.pin;
  pin.classList.toggle('active', on);
  pin.title = on ? 'Floating above other windows. Click to stop.' : 'Click to keep above other windows.';
}

// ---------------------------------------------------------------- tasks

$('#prevDay').addEventListener('click', () => { day = Days.add(day, -1); renderTasks(true); });
$('#nextDay').addEventListener('click', () => { day = Days.add(day, 1); renderTasks(true); });
$('#todayBtn').addEventListener('click', () => { day = Days.today(); renderTasks(true); });
$('#dayLabel').addEventListener('click', () => {
  const p = $('#dayPicker');
  p.value = day;
  try { p.showPicker(); } catch { /* older engines */ }
});
$('#dayPicker').addEventListener('change', (e) => {
  if (e.target.value) { day = e.target.value; renderTasks(true); }
});

const tasksOn = (key) => S.tasks
  .filter((t) => t.day === key)
  .sort((a, b) => (a.done !== b.done ? (a.done ? 1 : -1) : a.createdAt - b.createdAt));
const overdue = () => S.tasks.filter((t) => !t.done && t.day < Days.today()).sort((a, b) => (a.day < b.day ? -1 : 1));

function taskRow(t, showDay) {
  const editing = editingId === t.id;
  const missed = t.reminder && t.reminder < Date.now() && !t.done;
  const meta = (showDay || t.reminder) ? `<div class="meta">
      ${showDay ? `<span>${esc(Days.label(t.day))}</span>` : ''}
      ${t.reminder ? `<span class="${missed ? 'missed' : ''}">${ICON.bell}${esc(Days.time(t.reminder))}</span>` : ''}
    </div>` : '';
  const reminderEditor = reminderFor === t.id ? `<div class="remind-edit">
      <span class="muted">Remind ${esc(Days.inline(t.day))} at</span>
      <input type="time" class="rem-time" value="${t.reminder ? Days.hhmm(t.reminder) : Days.nextHour()}">
      <button class="btn primary" data-act="setRem">Set</button>
      ${t.reminder ? '<button class="btn" data-act="remRem">Remove</button>' : ''}
      <button class="btn" data-act="cancelRem">Cancel</button>
    </div>` : '';
  return `<div class="task ${t.done ? 'done' : ''}" data-id="${t.id}">
    <button class="check" data-act="toggle" title="${t.done ? 'Mark as not done' : 'Mark as done'}">${t.done ? ICON.checkFill : ICON.circle}</button>
    <div class="body">
      ${editing ? `<textarea class="edit" rows="1">${esc(t.title)}</textarea>` : `<div class="title">${esc(t.title)}</div>`}
      ${meta}${reminderEditor}
    </div>
    ${editing ? '' : `<div class="actions">
      <button class="icon sm" data-act="bell" title="Set reminder">${t.reminder ? ICON.bellFill : ICON.bell}</button>
      <button class="icon sm" data-act="delete" title="Delete">${ICON.trash}</button>
    </div>`}
  </div>`;
}

function renderTasks(force = false) {
  if (!S) return;
  const list = $('#taskList');
  // Don't rebuild the list under your cursor while you're typing in it.
  const a = document.activeElement;
  if (!force && a && list.contains(a) && a.matches('input, textarea')) return;

  const isToday = day === Days.today();
  $('#dayLabel').textContent = Days.label(day);
  $('#todayBtn').classList.toggle('hidden', isToday);
  $('#newTask').placeholder = `Add a task for ${Days.inline(day)}…`;

  const earlier = isToday ? overdue() : [];
  const items = tasksOn(day);
  let html = '';
  if (earlier.length) {
    html += '<div class="section-label">From earlier</div>' + earlier.map((t) => taskRow(t, true)).join('');
    if (items.length) html += `<div class="section-label">${esc(Days.label(day))}</div>`;
  }
  html += items.map((t) => taskRow(t, false)).join('');
  if (!items.length && !earlier.length) html = '<div class="empty">Nothing here yet.</div>';
  list.innerHTML = html;

  const done = items.filter((t) => t.done).length;
  $('#taskFooter').innerHTML = items.length
    ? `<span>${items.length - done} left</span>${done ? '<button id="clearDone">Clear done</button>' : ''}`
    : '';

  const edit = list.querySelector('textarea.edit');
  if (edit) {
    autoGrow(edit);
    edit.focus();
    edit.setSelectionRange(edit.value.length, edit.value.length);
  }
}

function autoGrow(el) {
  el.style.height = 'auto';
  el.style.height = el.scrollHeight + 'px';
}

$('#taskFooter').addEventListener('click', (e) => {
  if (e.target.id === 'clearDone') act('clearDone', day);
});

$('#taskList').addEventListener('click', (e) => {
  const row = e.target.closest('.task');
  const btn = e.target.closest('[data-act]');
  if (!row || !btn) return;
  const id = row.dataset.id;
  switch (btn.dataset.act) {
    case 'toggle': act('toggleTask', id); break;
    case 'delete': act('deleteTask', id); break;
    case 'bell': reminderFor = reminderFor === id ? null : id; editingId = null; renderTasks(true); break;
    case 'setRem': {
      const v = row.querySelector('.rem-time').value;
      reminderFor = null;
      if (v) act('setReminder', { id, time: v }); else renderTasks(true);
      break;
    }
    case 'remRem': reminderFor = null; act('setReminder', { id, time: null }); break;
    case 'cancelRem': reminderFor = null; renderTasks(true); break;
  }
});

$('#taskList').addEventListener('dblclick', (e) => {
  const title = e.target.closest('.title');
  if (!title) return;
  editingId = title.closest('.task').dataset.id;
  reminderFor = null;
  renderTasks(true);
});

$('#taskList').addEventListener('contextmenu', (e) => {
  const row = e.target.closest('.task');
  if (!row || e.target.matches('textarea, input')) return;
  e.preventDefault();
  act('taskMenu', row.dataset.id);
});

function commitEdit(el, save) {
  if (!editingId) return;
  const id = editingId;
  editingId = null;
  if (save) act('renameTask', { id, title: el.value });
  else renderTasks(true);
}

$('#taskList').addEventListener('keydown', (e) => {
  if (e.target.matches('textarea.edit')) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitEdit(e.target, true); }
    if (e.key === 'Escape') commitEdit(e.target, false);
  }
  if (e.target.matches('.rem-time') && e.key === 'Enter') {
    e.target.closest('.task').querySelector('[data-act=setRem]').click();
  }
});
$('#taskList').addEventListener('input', (e) => { if (e.target.matches('textarea.edit')) autoGrow(e.target); });
$('#taskList').addEventListener('focusout', (e) => {
  if (e.target.matches('textarea.edit') && editingId) commitEdit(e.target, true);
});

// add bar
let addWithReminder = false;
$('#addBell').addEventListener('click', () => {
  addWithReminder = !addWithReminder;
  if (addWithReminder) $('#addTime').value = Days.nextHour();
  paintAddBell();
});
function paintAddBell() {
  $('#addBell').innerHTML = addWithReminder ? ICON.bellFill : ICON.bell;
  $('#addBell').classList.toggle('active', addWithReminder);
  $('#addReminderRow').classList.toggle('hidden', !addWithReminder);
}
function addTask() {
  const input = $('#newTask');
  if (!input.value.trim()) return;
  act('addTask', { title: input.value, day, time: addWithReminder ? $('#addTime').value : null });
  input.value = '';
  addWithReminder = false;
  paintAddBell();
  input.focus();
}
$('#newTask').addEventListener('keydown', (e) => { if (e.key === 'Enter') addTask(); });
$('#addTime').addEventListener('keydown', (e) => { if (e.key === 'Enter') addTask(); });

// ---------------------------------------------------------------- notes

let notesTimer;
$('#notes').addEventListener('input', (e) => {
  clearTimeout(notesTimer);
  const text = e.target.value;
  notesTimer = setTimeout(() => act('setNotes', text), 300);
});
function renderNotes() {
  const n = $('#notes');
  if (document.activeElement !== n && n.value !== S.notes) n.value = S.notes;
}

// ---------------------------------------------------------------- study

const RING_C = 2 * Math.PI * 72;
$('#ringProg').setAttribute('stroke-dasharray', RING_C);

const timerCmd = (cmd, arg) => act('timer', { cmd, arg });
$('#ring').addEventListener('click', () => timerCmd('toggle'));
$('#startBtn').addEventListener('click', () => timerCmd('toggle'));
$('#stopBtn').addEventListener('click', () => timerCmd('stop'));
$('#skipBtn').addEventListener('click', () => timerCmd('skip'));
$('#phases').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-phase]');
  if (b && !b.disabled) timerCmd('select', b.dataset.phase);
});
$('#openLog').addEventListener('click', () => act('openLog'));

const PHASE = { focus: 'Focus', shortBreak: 'Short break', longBreak: 'Long break' };

/** Fast path: called ~4×/second while the timer runs. Only touches text/attributes. */
function renderTimer() {
  if (!T || !S) return;
  const active = T.state !== 'idle';
  const isBreak = T.phase !== 'focus';

  // header pill on other tabs
  const pill = $('#timerPill');
  pill.classList.toggle('hidden', !active || tab === 'study');
  pill.classList.toggle('break', isBreak);
  pill.textContent = (T.state === 'paused' ? '❚❚ ' : '') + Days.clock(T.timeLeft);

  for (const b of document.querySelectorAll('#phases button')) {
    b.classList.toggle('on', b.dataset.phase === T.phase);
    b.disabled = active && b.dataset.phase !== T.phase;
  }
  $('#clock').textContent = Days.clock(T.timeLeft);
  $('#status').textContent = T.state === 'paused' ? 'Paused'
    : T.state === 'running' ? (isBreak ? `${PHASE[T.phase]} · relax` : 'Focusing')
    : (isBreak ? PHASE[T.phase] : 'Ready to focus');
  $('#ring').classList.toggle('break', isBreak);
  $('#ringProg').setAttribute('stroke-dashoffset', RING_C * (1 - T.progress));

  const dots = Math.max(1, T.longBreakEvery);
  const dotsEl = $('#dots');
  if (dotsEl.childElementCount !== dots || dotsEl.dataset.done !== String(T.cycleCount)) {
    dotsEl.innerHTML = Array.from({ length: dots }, (_, i) => `<i class="${i < T.cycleCount ? 'on' : ''}"></i>`).join('');
    dotsEl.dataset.done = T.cycleCount;
    dotsEl.title = `${T.cycleCount} of ${dots} focus sessions until a long break`;
  }

  const label = T.state === 'running' ? 'Pause' : T.state === 'paused' ? 'Resume' : 'Start';
  const startBtn = $('#startBtn');
  if (startBtn.dataset.label !== label) {
    startBtn.innerHTML = `${T.state === 'running' ? ICON.pause : ICON.play}<span>${label}</span>`;
    startBtn.dataset.label = label;
  }
  $('#stopBtn').disabled = !active;
}

function renderStudy() {
  renderSelects();
  renderFinished();
  renderToday();
  renderSettingsValues();
}

// subject + task selects (only rebuilt when their options change, so an open dropdown isn't closed)
function renderSelects() {
  const subj = $('#subjectSel');
  const sig = JSON.stringify(S.subjects.map((s) => [s.id, s.name]));
  if (subj.dataset.sig !== sig) {
    subj.innerHTML = `<option value="">Choose a subject</option>`
      + S.subjects.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')
      + `<option value="__new">New subject…</option>`;
    subj.dataset.sig = sig;
  }
  const current = Stats.subject(S, T.subjectId);
  subj.value = current ? current.id : '';
  $('#subjectDot').style.background = current ? subjectColor(current) : 'var(--line)';

  const sel = $('#taskSel');
  const candidates = [...overdue(), ...tasksOn(Days.today()).filter((t) => !t.done)];
  const tsig = JSON.stringify(candidates.map((t) => [t.id, t.title]));
  if (sel.dataset.sig !== tsig) {
    sel.innerHTML = `<option value="">${candidates.length ? 'Link a task (optional)' : 'No open tasks today'}</option>`
      + candidates.map((t) => `<option value="${t.id}">${esc(t.title)}</option>`).join('');
    sel.dataset.sig = tsig;
  }
  sel.value = candidates.some((t) => t.id === T.linkedTaskId) ? T.linkedTaskId : '';
}

$('#subjectSel').addEventListener('change', (e) => {
  if (e.target.value === '__new') {
    $('#newSubjectRow').classList.remove('hidden');
    $('#newSubject').focus();
    e.target.value = T.subjectId || '';
  } else {
    timerCmd('subject', e.target.value || null);
  }
});
async function addSubject() {
  const name = $('#newSubject').value;
  $('#newSubject').value = '';
  $('#newSubjectRow').classList.add('hidden');
  const s = await act('addSubject', name);
  if (s) timerCmd('subject', s.id);
}
$('#addSubjectBtn').addEventListener('click', addSubject);
$('#newSubject').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') addSubject();
  if (e.key === 'Escape') $('#newSubjectRow').classList.add('hidden');
});
$('#taskSel').addEventListener('change', (e) => timerCmd('task', e.target.value || null));

// "what did you get done?" card
function renderFinished() {
  const box = $('#finished');
  const s = T.justFinished;
  const linked = S.tasks.find((t) => t.id === T.linkedTaskId && !t.done);
  const sig = s ? `${s.id}|${s.note}|${linked ? linked.id : ''}` : '';
  if (box.dataset.sig === sig) return;
  if (box.contains(document.activeElement)) return; // typing a note
  box.dataset.sig = sig;
  if (!s) { box.innerHTML = ''; return; }
  const subject = Stats.subject(S, s.subjectId);
  box.innerHTML = `<div class="card finished">
    <div class="head">${s.completed ? ICON.seal : ICON.clockCheck}
      <span class="title">Logged ${Days.duration(s.seconds)}${subject ? ` of ${esc(subject.name)}` : ''}</span>
      <button class="icon sm" id="dismissFinished" title="Dismiss">${ICON.x}</button></div>
    ${s.note ? `<div class="saved">“${esc(s.note)}”</div>`
      : '<input class="text-input" id="sessionNote" placeholder="What did you get done?">'}
    ${linked ? `<button class="link" id="markLinked">Mark “${esc(linked.title)}” done</button>` : ''}
  </div>`;
}
$('#finished').addEventListener('click', (e) => {
  if (e.target.closest('#dismissFinished')) timerCmd('dismiss');
  if (e.target.closest('#markLinked')) {
    act('toggleTask', T.linkedTaskId);
    timerCmd('task', null);
  }
});
$('#finished').addEventListener('keydown', (e) => {
  if (e.target.id === 'sessionNote' && e.key === 'Enter') {
    const note = e.target.value;
    e.target.blur();
    act('setSessionNote', { id: T.justFinished.id, note });
  }
});

function renderToday() {
  const seconds = Stats.secondsOn(S, Days.today());
  const goal = Math.max(1, S.settings.dailyGoalMinutes * 60);
  const count = Stats.sessionsOn(S, Days.today()).length;
  const streak = Stats.streak(S);
  $('#todayCard').innerHTML = `
    <div class="top"><b>Today</b>${streak ? `<span class="streak">${ICON.flame}${streak}-day streak</span>` : ''}</div>
    <div class="nums"><span class="big">${Days.duration(seconds)}</span>
      <span class="faint" style="font-size:11px">of ${Days.duration(goal)} goal</span>
      <span class="spacer"></span><span class="faint" style="font-size:11px">${count} session${count === 1 ? '' : 's'}</span></div>
    <div class="bar"><div style="width:${Math.min(100, (seconds / goal) * 100)}%"></div></div>
    ${seconds >= goal ? '<div class="goal-hit">Goal reached. Nice work!</div>' : ''}`;
}

// settings panel (built once; values updated in place so rapid clicks are never lost)
const steps = {};
(function buildSettings() {
  const p = $('#settingsPanel');
  const heading = (t) => { const d = document.createElement('div'); d.className = 'section-label'; d.style.padding = '0'; d.textContent = t; p.append(d); };
  const addStep = (cfg) => {
    const c = stepControl(cfg);
    c.onChange((value, key) => act('setSetting', { key, value }));
    steps[cfg.key] = c;
    p.append(c.el);
  };
  const addCheck = (key, label) => {
    const l = document.createElement('label');
    l.className = 'check';
    l.innerHTML = `<input type="checkbox" data-key="${key}"><span>${esc(label)}</span>`;
    l.querySelector('input').addEventListener('change', (e) => act('setSetting', { key, value: e.target.checked }));
    p.append(l);
  };
  const min = (v) => `${v} min`;
  heading('Timer');
  addStep({ key: 'focusMinutes', label: 'Focus', min: 5, max: 120, step: 5, fmt: min });
  addStep({ key: 'shortBreakMinutes', label: 'Short break', min: 1, max: 30, fmt: min });
  addStep({ key: 'longBreakMinutes', label: 'Long break', min: 5, max: 60, step: 5, fmt: min });
  addStep({ key: 'longBreakEvery', label: 'Long break after', min: 2, max: 8, fmt: (v) => `${v} sessions` });
  p.append(document.createElement('hr'));
  heading('Behaviour');
  addCheck('autoStartBreaks', 'Start breaks automatically');
  addCheck('autoStartFocus', 'Start next focus automatically');
  addCheck('openAtLogin', 'Open when I log in');
  p.append(document.createElement('hr'));
  heading('Goal');
  addStep({ key: 'dailyGoalMinutes', label: 'Daily study goal', min: 15, max: 720, step: 15, fmt: (v) => Days.duration(v * 60) });

  // Study Tracker backend
  p.append(document.createElement('hr'));
  heading('Study Tracker (heatmap)');
  const syncWrap = document.createElement('div');
  syncWrap.className = 'sync-wrap';
  syncWrap.innerHTML = `
    <input class="text-input" id="syncUrl" placeholder="http://<server>:8099">
    <input class="text-input" id="syncKey" placeholder="API key (STUDY_KEY on server)" type="password" autocomplete="off">
    <div class="sync-row">
      <button class="btn" id="syncConnect">Connect</button>
      <button class="btn" id="syncNow">Sync now</button>
      <button class="btn" id="syncHeatmap">Heatmap ↗</button>
      <button class="btn" id="syncLogout">Disconnect</button>
    </div>
    <div class="sync-status faint" id="syncStatus"></div>
  `;
  p.append(syncWrap);
  const syncMsg = (msg, bad) => { const el = $('#syncStatus'); if (el) { el.textContent = msg; el.style.color = bad ? 'var(--warn)' : ''; } };
  const syncArgs = () => ({
    serverUrl: $('#syncUrl').value.trim(),
    key: $('#syncKey').value.trim(),
    deviceName: 'sticky-todo',
  });
  $('#syncConnect').addEventListener('click', async () => {
    syncMsg('Connecting…');
    const r = await act('syncConnect', syncArgs());
    syncMsg(r?.error ? r.error : `Connected. Synced ${r?.sync?.upserted ?? 0} session(s).`, !!r?.error);
  });
  $('#syncNow').addEventListener('click', async () => {
    syncMsg('Syncing…');
    const r = await act('syncNow');
    syncMsg(r?.error ? r.error : `Synced (${r?.pulled ?? 0} sessions on server).`, !!r?.error);
  });
  $('#syncHeatmap').addEventListener('click', () => act('syncOpenDashboard'));
  $('#syncLogout').addEventListener('click', async () => {
    await act('syncLogout');
    $('#syncKey').value = '';
    syncMsg('Disconnected. Local data kept.');
  });
})();

function renderSettingsValues() {
  for (const [key, c] of Object.entries(steps)) c.set(S.settings[key]);
  for (const box of document.querySelectorAll('#settingsPanel input[type=checkbox]')) box.checked = !!S.settings[box.dataset.key];
  const url = $('#syncUrl');
  if (url && document.activeElement !== url) url.value = S.settings.syncServerUrl || 'http://datascience-box.taild8e2dd.ts.net:8099';
  const key = $('#syncKey');
  if (key && document.activeElement !== key) key.value = S.settings.syncKey || '';
  const st = $('#syncStatus');
  if (st && document.activeElement?.id !== 'syncKey') {
    if (S.settings.syncKey) {
      const when = S.settings.lastSyncAt ? new Date(S.settings.lastSyncAt).toLocaleString() : 'never';
      st.textContent = `Connected. Last sync: ${when}.`;
      st.style.color = '';
    } else if (!st.textContent || st.textContent.startsWith('Connected')) {
      st.textContent = 'Not connected. Logs appear on the Study Tracker heatmap once connected.';
      st.style.color = '';
    }
  }
}

$('#settingsBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  $('#settingsPanel').classList.toggle('hidden');
});
document.addEventListener('mousedown', (e) => {
  const p = $('#settingsPanel');
  if (!p.classList.contains('hidden') && !p.contains(e.target) && !e.target.closest('#settingsBtn')) p.classList.add('hidden');
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') $('#settingsPanel').classList.add('hidden');
});
