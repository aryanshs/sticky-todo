// Study Log window: stats, heat-map calendar, sessions per day, charts.

let S = null;
let selected = Days.today();
let month = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })();
let editingNote = null;
let pending = false;

const act = (name, arg) => window.api.act(name, arg);

act('getState').then(({ data }) => { S = data; render(); });
window.api.on('state', (d) => {
  S = d;
  // Wait while a note is being typed, so the field isn't replaced under you.
  if (document.activeElement && document.activeElement.closest('.session, .modal')) { pending = true; return; }
  render();
});
document.addEventListener('focusout', () => setTimeout(() => { if (pending) { pending = false; render(); } }, 0));

function render() {
  if (!S) return;
  renderStats();
  renderSyncBar();
  renderCalendar();
  renderBreakdown();
  renderDay();
  renderWeek();
}

const sum = (list) => list.reduce((n, s) => n + s.seconds, 0);

function renderSyncBar() {
  const bar = $('#syncbar');
  if (!bar) return;
  const connected = !!S.settings.syncKey;
  const when = S.settings.lastSyncAt ? new Date(S.settings.lastSyncAt).toLocaleString() : 'never';
  bar.innerHTML = `<span class="faint">${connected ? `Study Tracker connected · last sync ${esc(when)}` : 'Study Tracker not connected (set API key in the Study tab settings to update the server heatmap)'}</span>
    <span class="spacer"></span>
    ${connected ? '<button class="link" id="openHeatmap">GitHub-style heatmap ↗</button>' : ''}`;
  const btn = $('#openHeatmap');
  if (btn) btn.addEventListener('click', () => act('syncOpenDashboard'));
}

// ---------------------------------------------------------------- stats

function renderStats() {
  const now = new Date();
  const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay()).getTime();
  const byDay = Stats.byDay(S);
  const streak = Stats.streak(S);
  const stats = [
    ['Today', ICON.sun, Days.duration(Stats.secondsOn(S, Days.today()))],
    ['This week', ICON.calendar, Days.duration(sum(S.sessions.filter((s) => s.start >= weekStart)))],
    ['Streak', ICON.flame, `${streak} day${streak === 1 ? '' : 's'}`],
    ['Best day', ICON.trophy, Days.duration(Math.max(0, ...Object.values(byDay)))],
    ['All time', ICON.hourglass, Days.duration(sum(S.sessions))],
  ];
  $('#stats').innerHTML = stats.map(([label, icon, value]) =>
    `<div class="card stat"><div class="label">${icon}${label}</div><div class="value">${value}</div></div>`).join('');
}

// ---------------------------------------------------------------- calendar

function heat(v) {
  if (v <= 0) return 'var(--paper)';
  const a = 0.18 + 0.72 * Math.min(1, v);
  return `color-mix(in srgb, var(--accent) ${Math.round(a * 100)}%, transparent)`;
}

function renderCalendar() {
  const byDay = Stats.byDay(S);
  const goal = Math.max(1, S.settings.dailyGoalMinutes * 60);
  const y = month.getFullYear();
  const m = month.getMonth();
  const days = new Date(y, m + 1, 0).getDate();
  const lead = new Date(y, m, 1).getDay(); // weeks start on Sunday
  const wd = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  let cells = wd.map((d) => `<div class="wd">${d}</div>`).join('');
  cells += '<div class="cell blank"></div>'.repeat(lead);
  for (let d = 1; d <= days; d++) {
    const key = Days.key(new Date(y, m, d));
    const secs = byDay[key] || 0;
    const v = secs / goal;
    const cls = ['cell', key === Days.today() ? 'today' : '', key === selected ? 'selected' : ''].join(' ');
    const fg = v > 0.6 ? 'color: var(--paper)' : '';
    cells += `<div class="${cls}" data-day="${key}" style="background:${heat(v)};${fg}" title="${secs ? Days.duration(secs) : 'No study'}">
      ${d}${secs ? `<small>${Days.duration(secs)}</small>` : ''}</div>`;
  }

  $('#calendar').innerHTML = `
    <div class="cal-head">
      <span class="month">${month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
      <button class="icon" data-nav="-1" title="Previous month">${ICON.chevL}</button>
      <button class="link" data-nav="0">Today</button>
      <button class="icon" data-nav="1" title="Next month">${ICON.chevR}</button>
    </div>
    <div class="cal-grid">${cells}</div>
    <div class="legend">Less ${[0, 0.25, 0.5, 0.75, 1].map((v) => `<i style="background:${heat(v)}"></i>`).join('')} More (goal)</div>`;
}

$('#calendar').addEventListener('click', (e) => {
  const nav = e.target.closest('[data-nav]');
  if (nav) {
    const n = Number(nav.dataset.nav);
    if (n === 0) {
      const d = new Date();
      month = new Date(d.getFullYear(), d.getMonth(), 1);
      selected = Days.today();
    } else {
      month = new Date(month.getFullYear(), month.getMonth() + n, 1);
    }
    render();
    return;
  }
  const cell = e.target.closest('[data-day]');
  if (cell) { selected = cell.dataset.day; editingNote = null; render(); }
});

// ---------------------------------------------------------------- month breakdown

function renderBreakdown() {
  const y = month.getFullYear();
  const m = month.getMonth();
  const inMonth = S.sessions.filter((s) => { const d = new Date(s.start); return d.getFullYear() === y && d.getMonth() === m; });
  const groups = {};
  for (const s of inMonth) groups[s.subjectId || ''] = (groups[s.subjectId || ''] || 0) + s.seconds;
  const rows = Object.entries(groups).sort((a, b) => b[1] - a[1]);
  const max = rows.length ? rows[0][1] : 1;
  const name = month.toLocaleDateString(undefined, { month: 'long' });

  $('#breakdown').innerHTML = `<div class="card-title">${name} by subject</div>` + (rows.length
    ? rows.map(([id, secs]) => {
      const s = Stats.subject(S, id);
      return `<div class="brow"><span class="name">${esc(s ? s.name : 'No subject')}</span>
        <div class="track"><div class="fill" style="width:${(secs / max) * 100}%;background:${subjectColor(s)}"></div></div>
        <span class="amt">${Days.duration(secs)}</span></div>`;
    }).join('')
    : '<div class="faint" style="font-size:12px">No study logged this month.</div>');
}

// ---------------------------------------------------------------- day detail

function renderDay() {
  const list = Stats.sessionsOn(S, selected);
  const total = sum(list);
  const date = Days.parse(selected).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  const rows = list.map((s) => {
    const subject = Stats.subject(S, s.subjectId);
    const editing = editingNote === s.id;
    return `<div class="session" data-id="${s.id}">
      <div class="stripe" style="background:${subjectColor(subject)}"></div>
      <div class="info">
        <div class="line1"><b>${esc(subject ? subject.name : 'No subject')}</b>
          <span class="when">${Days.time(s.start)} – ${Days.time(s.end)}</span>
          ${s.completed ? '' : '<span class="early">stopped early</span>'}
          <span class="dur">${Days.duration(s.seconds)}</span></div>
        ${s.taskTitle ? `<div class="task">${ICON.link}${esc(s.taskTitle)}</div>` : ''}
        ${editing ? `<input class="text-input note-input" value="${esc(s.note)}" placeholder="What did you get done?">`
          : s.note ? `<div class="note">${esc(s.note)}</div>` : ''}
      </div>
      <div class="tools">
        <button class="icon sm" data-act="note" title="Edit note">${ICON.edit}</button>
        <button class="icon sm" data-act="delete" title="Delete session">${ICON.trash}</button>
      </div>
    </div>`;
  }).join('');

  $('#dayDetail').innerHTML = `
    <div class="day-head"><span class="date">${date}</span>
      ${total ? `<span class="muted">· ${Days.duration(total)}</span>` : ''}
      <span class="spacer"></span>
      <button class="link" id="logTime">${ICON.plus}Log time</button></div>
    ${list.length ? `<div class="sessions">${rows}</div>` : '<div class="faint" style="font-size:12px;padding:6px 0">No sessions on this day.</div>'}`;

  const input = $('#dayDetail .note-input');
  if (input) { input.focus(); input.select(); }
}

$('#dayDetail').addEventListener('click', (e) => {
  if (e.target.closest('#logTime')) { openManual(); return; }
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const id = b.closest('.session').dataset.id;
  if (b.dataset.act === 'delete') act('deleteSession', id);
  if (b.dataset.act === 'note') { editingNote = id; renderDay(); }
});
$('#dayDetail').addEventListener('keydown', (e) => {
  if (!e.target.matches('.note-input')) return;
  if (e.key === 'Enter') {
    const id = e.target.closest('.session').dataset.id;
    editingNote = null;
    e.target.blur();
    act('setSessionNote', { id, note: e.target.value });
  }
  if (e.key === 'Escape') { editingNote = null; renderDay(); }
});

// ---------------------------------------------------------------- manual entry

const duration = stepControl({ key: 'minutes', label: '', min: 5, max: 600, step: 5, fmt: (v) => Days.duration(v * 60) });
$('#mDuration').append(duration.el);

function openManual() {
  $('#mSubject').innerHTML = '<option value="">No subject</option>'
    + S.subjects.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  const h = Math.max(0, new Date().getHours() - 1);
  $('#mTime').value = `${String(h).padStart(2, '0')}:00`;
  duration.set(30);
  $('#mNote').value = '';
  $('#manual').classList.remove('hidden');
}
const closeManual = () => $('#manual').classList.add('hidden');
$('#mCancel').addEventListener('click', closeManual);
$('#manual').addEventListener('mousedown', (e) => { if (e.target.id === 'manual') closeManual(); });
$('#mAdd').addEventListener('click', () => {
  act('logManual', {
    subjectId: $('#mSubject').value || null, day: selected, time: $('#mTime').value || '12:00',
    minutes: duration.get(), note: $('#mNote').value,
  });
  closeManual();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeManual(); });

// ---------------------------------------------------------------- last 7 days chart (stacked bars, plain SVG)

function renderWeek() {
  const days = Array.from({ length: 7 }, (_, i) => Days.add(Days.today(), i - 6));
  const perDay = days.map((d) => {
    const groups = {};
    for (const s of Stats.sessionsOn(S, d)) groups[s.subjectId || ''] = (groups[s.subjectId || ''] || 0) + s.seconds / 60;
    return groups;
  });
  const used = new Set(perDay.flatMap((g) => Object.keys(g)));
  const order = [...S.subjects.map((s) => s.id), ''].filter((id) => used.has(id));

  const goal = S.settings.dailyGoalMinutes;
  const tallest = Math.max(goal, ...perDay.map((g) => Object.values(g).reduce((a, b) => a + b, 0)));
  const step = tallest > 300 ? 120 : tallest > 150 ? 60 : 30;
  const top = Math.ceil((tallest * 1.08) / step) * step;

  const W = 480; const H = 190; const padL = 4; const padR = 48; const padT = 8; const padB = 22;
  const plotW = W - padL - padR; const plotH = H - padT - padB;
  const y = (min) => padT + plotH - (min / top) * plotH;
  const slot = plotW / 7; const barW = slot * 0.62;

  let g = '';
  for (let v = 0; v <= top; v += step) {
    g += `<line class="grid" x1="${padL}" x2="${padL + plotW}" y1="${y(v)}" y2="${y(v)}"/>`;
    g += `<text x="${W - padR + 6}" y="${y(v) + 3}">${Days.duration(v * 60)}</text>`;
  }
  days.forEach((d, i) => {
    const x = padL + slot * i + (slot - barW) / 2;
    let acc = 0;
    order.forEach((id) => {
      const mins = perDay[i][id] || 0;
      if (!mins) return;
      const y0 = y(acc); const y1 = y(acc + mins);
      g += `<rect x="${x}" y="${y1}" width="${barW}" height="${Math.max(0, y0 - y1 - 1)}" rx="3" fill="${subjectColor(Stats.subject(S, id))}"><title>${esc(Stats.subject(S, id)?.name || 'No subject')}: ${Days.duration(mins * 60)}</title></rect>`;
      acc += mins;
    });
    const label = Days.parse(d).toLocaleDateString(undefined, { weekday: 'short' });
    g += `<text x="${padL + slot * i + slot / 2}" y="${H - 6}" text-anchor="middle">${label}</text>`;
  });
  g += `<line class="goal" x1="${padL}" x2="${padL + plotW}" y1="${y(goal)}" y2="${y(goal)}"/>`;
  g += `<text x="${padL + 2}" y="${y(goal) - 4}" style="font-size:9px">goal</text>`;

  $('#week').innerHTML = `<div class="card-title">Last 7 days</div>
    <div class="chart"><svg viewBox="0 0 ${W} ${H}">${g}</svg></div>
    <div class="chart-legend">${order.map((id) => {
      const s = Stats.subject(S, id);
      return `<span><i style="background:${subjectColor(s)}"></i>${esc(s ? s.name : 'No subject')}</span>`;
    }).join('')}</div>`;
}
