const STORE = 'focus-forge-v2';
const FIREBASE_CONFIG = { apiKey: 'AIzaSyA49W8ytzaZUYPHZ2WgNY3hNIiermAaXcc', authDomain: 'spidey-missions.firebaseapp.com', projectId: 'spidey-missions', storageBucket: 'spidey-missions.firebasestorage.app', messagingSenderId: '100534405703', appId: '1:100534405703:web:7f2272cbe38bc33c2e7f62' };
const $ = (id) => document.getElementById(id);
const dayKey = (date = new Date()) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};
const dateForOffset = (offset) => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return dayKey(date);
};
const escapeHtml = (text) => String(text).replace(/[&<>'"]/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[char]));

let state;
try { state = JSON.parse(localStorage.getItem(STORE) || localStorage.getItem('focus-forge-v1') || '{"tasks":[],"focus":0,"xp":0,"dates":[],"habits":{}}'); } catch { state = { tasks: [], focus: 0, xp: 0, dates: [], habits: {} }; }
state.tasks ||= []; state.focus ||= 0; state.xp ||= 0; state.dates ||= []; state.habits ||= {};

let selectedMinutes = 25;
let remaining = selectedMinutes * 60;
let timerId = null;
let activeTask = '';
let selectedTaskDate = dayKey();
let cloudUser = null;
let cloudUnsubscribe = null;
let applyingCloudState = false;

function normalizeState(value) { value ||= {}; value.tasks ||= []; value.focus ||= 0; value.xp ||= 0; value.dates ||= []; value.habits ||= {}; return value; }
function cloudStatus(message) { if ($('syncStatus')) $('syncStatus').textContent = message; }
function persist() {
  localStorage.setItem(STORE, JSON.stringify(state)); render(); renderHabits(); renderAvatar();
  if (cloudUser && !applyingCloudState && window.firebase) firebase.firestore().collection('users').doc(cloudUser.uid).set({ state, updatedAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true }).catch(() => cloudStatus('Synchronisierung wartet auf eine Verbindung.'));
}
function initCloud() {
  if (!window.firebase) { cloudStatus('Synchronisierung ist gerade nicht erreichbar.'); return; }
  try {
    if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
    firebase.auth().onAuthStateChanged((user) => {
      cloudUser = user;
      if (cloudUnsubscribe) cloudUnsubscribe();
      if (!user) { cloudStatus('Melde dich mit Google an, um Mac und iPhone zu verbinden.'); return; }
      cloudStatus(`Synchronisiert als ${user.email || 'Google-Konto'}.`);
      const ref = firebase.firestore().collection('users').doc(user.uid);
      cloudUnsubscribe = ref.onSnapshot((snapshot) => {
        if (!snapshot.exists || !snapshot.data().state) { ref.set({ state, updatedAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true }); return; }
        applyingCloudState = true; state = normalizeState(snapshot.data().state); localStorage.setItem(STORE, JSON.stringify(state)); render(); renderHabits(); renderAvatar(); applyingCloudState = false;
      }, () => cloudStatus('Synchronisierung konnte gerade nicht geladen werden.'));
    });
  } catch { cloudStatus('Synchronisierung konnte nicht gestartet werden.'); }
}
function formatDate(date) { return new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }).format(date); }
function relativeDate(date) { const diff = Math.round((new Date(date + 'T12:00:00') - new Date(dayKey() + 'T12:00:00')) / 86400000); return diff === 0 ? 'Heute' : diff === 1 ? 'Morgen' : diff === 2 ? 'Übermorgen' : formatDate(new Date(date + 'T12:00:00')); }
function addTask(title, date = dayKey(), xp = 20) {
  if (!title.trim()) return;
  state.tasks.unshift({ id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()), title: title.trim(), date, xp: Number(xp), done: false, createdAt: Date.now() });
  persist();
}
function toggleTask(id) {
  const task = state.tasks.find((item) => item.id === id); if (!task) return;
  task.done = !task.done;
  state.xp = Math.max(0, state.xp + (task.done ? task.xp : -task.xp));
  if (task.done && !state.dates.includes(dayKey())) state.dates.push(dayKey());
  persist();
}
function deleteTask(id) { const task = state.tasks.find((item) => item.id === id); if (task?.done) state.xp = Math.max(0, state.xp - task.xp); state.tasks = state.tasks.filter((item) => item.id !== id); persist(); }
function startTask(id) {
  const task = state.tasks.find((item) => item.id === id); if (!task) return;
  activeTask = task.title; $('timerState').textContent = `Fokus auf: ${task.title}`; showView('todayView'); window.scrollTo({ top: 0, behavior: 'smooth' });
}

function render() {
  const today = dayKey();
  const tasks = state.tasks.filter((task) => task.date === today);
  const done = tasks.filter((task) => task.done).length;
  $('dateLabel').textContent = formatDate(new Date()).toUpperCase();
  $('doneCount').textContent = done;
  $('focusMinutes').textContent = state.focus;
  $('taskList').innerHTML = tasks.map((task) => `<article class="task ${task.done ? 'done' : ''}"><button class="check" data-toggle="${task.id}" aria-label="Aufgabe erledigen">${task.done ? '✓' : ''}</button><button class="task-title" data-start="${task.id}">${escapeHtml(task.title)}</button><span class="task-xp">+${task.xp} XP</span><button class="delete-task" data-delete="${task.id}" aria-label="Aufgabe löschen">×</button></article>`).join('');
  $('emptyState').hidden = tasks.length > 0;
  const completedThisWeek = state.tasks.filter((task) => task.done && task.date >= dateForOffset(-6) && task.date <= today).length;
  const level = Math.floor(state.xp / 100) + 1; const withinLevel = state.xp % 100;
  $('levelNumber').textContent = level; $('levelText').textContent = level; $('xpText').textContent = withinLevel; $('xpBar').style.width = `${withinLevel}%`;
  $('weeklyTasks').textContent = completedThisWeek; $('streakCount').textContent = streak(); $('bestStreak').textContent = streak();
  renderCalendar(); renderMiniCalendar();
}
function streak() { let count = 0; for (let i = 0; i < 30; i++) { if (state.dates.includes(dateForOffset(-i))) count++; else break; } return count; }
function renderCalendar() {
  const days = Array.from({ length: 7 }, (_, index) => { const date = new Date(); date.setDate(date.getDate() + index); return date; });
  $('calendarGrid').innerHTML = days.map((date) => { const key = dayKey(date); const tasks = state.tasks.filter((task) => task.date === key); return `<section class="calendar-day ${key === dayKey() ? 'today' : ''}"><p>${new Intl.DateTimeFormat('de-DE', { weekday: 'short' }).format(date)}</p><h2>${date.getDate()}</h2><div>${tasks.length ? tasks.map((task) => `<button class="calendar-task ${task.done ? 'done' : ''}" data-start="${task.id}">${task.done ? '✓ ' : ''}${escapeHtml(task.title)}</button>`).join('') : '<span class="calendar-empty">Frei</span>'}</div></section>`; }).join('');
}
function renderMiniCalendar() {
  const labels = ['Heute', 'Morgen', 'Übermorgen'];
  const rows = labels.flatMap((label, offset) => state.tasks.filter((task) => task.date === dateForOffset(offset)).slice(0, 3).map((task) => `<button class="mini-row ${task.done ? 'done' : ''}" data-start="${task.id}"><b>${label}</b><span>${task.done ? '✓ ' : ''}${escapeHtml(task.title)}</span></button>`));
  $('miniCalendar').innerHTML = rows.length ? rows.join('') : '<p class="mini-empty">Noch nichts geplant — füge deine erste Mission hinzu.</p>';
}
function renderHabits() { document.querySelectorAll('.habit').forEach((button) => button.classList.toggle('done', Boolean(state.habits[button.dataset.habit]))); }
function renderAvatar() { const level = Math.floor(state.xp / 100) + 1; $('heroAvatar').className = `hero-character pixel-hero ${level >= 5 ? 'power-3' : level >= 3 ? 'power-2' : ''}`; }

function setChosenDate(date) {
  selectedTaskDate = date; $('taskDateInput').value = date;
  document.querySelectorAll('.day-pick').forEach((button) => button.classList.toggle('active', date === dateForOffset(Number(button.dataset.dayOffset))));
}
function showView(id) {
  document.querySelectorAll('.view').forEach((view) => view.classList.toggle('active', view.id === id));
  document.querySelectorAll('.nav-link').forEach((button) => button.classList.toggle('active', button.dataset.view === id));
}
function displayTimer() { const mins = String(Math.floor(remaining / 60)).padStart(2, '0'); const secs = String(remaining % 60).padStart(2, '0'); $('timerTitle').textContent = `${mins}:${secs}`; }
function resetTimer() { clearInterval(timerId); timerId = null; remaining = selectedMinutes * 60; $('timerButton').textContent = 'Start'; if (!activeTask) $('timerState').textContent = 'Bereit für eine Fokus-Session?'; displayTimer(); }

$('taskForm').addEventListener('submit', (event) => { event.preventDefault(); addTask($('taskInput').value); $('taskInput').value = ''; });
$('addTaskButton').addEventListener('click', () => { $('dialogTaskInput').value = ''; setChosenDate(dayKey()); $('taskDialog').showModal(); });
$('taskDialog').querySelector('.dialog-close').addEventListener('click', (event) => { event.preventDefault(); $('taskDialog').close(); });
document.querySelectorAll('.day-pick').forEach((button) => button.addEventListener('click', () => setChosenDate(dateForOffset(Number(button.dataset.dayOffset)))));
$('taskDateInput').addEventListener('change', () => setChosenDate($('taskDateInput').value));
 $('dialogForm').addEventListener('submit', (event) => {
  event.preventDefault();
  if (event.submitter?.classList.contains('dialog-close')) { $('taskDialog').close(); return; }
  addTask($('dialogTaskInput').value, selectedTaskDate, $('xpSelect').value); $('taskDialog').close();
 });
document.addEventListener('click', (event) => { const target = event.target.closest('[data-toggle],[data-delete],[data-start]'); if (!target) return; if (target.dataset.toggle) toggleTask(target.dataset.toggle); if (target.dataset.delete) deleteTask(target.dataset.delete); if (target.dataset.start) startTask(target.dataset.start); });
document.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => showView(button.dataset.view)));
document.querySelectorAll('.preset').forEach((button) => button.addEventListener('click', () => { selectedMinutes = Number(button.dataset.minutes); document.querySelectorAll('.preset').forEach((item) => item.classList.toggle('active', item === button)); resetTimer(); }));
$('timerButton').addEventListener('click', () => { if (timerId) { clearInterval(timerId); timerId = null; $('timerButton').textContent = 'Start'; return; } $('timerButton').textContent = 'Pause'; timerId = setInterval(() => { remaining--; displayTimer(); if (remaining <= 0) { clearInterval(timerId); timerId = null; state.focus += selectedMinutes; activeTask = ''; $('timerButton').textContent = 'Start'; $('timerState').textContent = `Stark. ${selectedMinutes} Fokus-Minuten gesammelt.`; persist(); resetTimer(); } }, 1000); });
$('resetTimer').addEventListener('click', resetTimer);
document.querySelectorAll('.habit').forEach((button) => button.addEventListener('click', () => { const name = button.dataset.habit; state.habits[name] = !state.habits[name]; persist(); }));
document.querySelectorAll('.workout-start').forEach((button) => button.addEventListener('click', () => { addTask(button.dataset.workout, dayKey(), 40); activeTask = button.dataset.workout; showView('todayView'); window.scrollTo({ top: 0, behavior: 'smooth' }); }));
$('settingsButton').addEventListener('click', () => $('settingsDialog').showModal());
$('loginSync').addEventListener('click', (event) => { event.preventDefault(); if (!window.firebase) return cloudStatus('Synchronisierung ist gerade nicht erreichbar.'); if (firebase.auth().currentUser) return cloudStatus('Dieses Gerät ist bereits verbunden.'); cloudStatus('Google-Anmeldung wird geöffnet …'); firebase.auth().signInWithRedirect(new firebase.auth.GoogleAuthProvider()); });
$('exportData').addEventListener('click', (event) => { event.preventDefault(); const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }); const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = 'focus-forge-backup.json'; link.click(); URL.revokeObjectURL(link.href); });

setChosenDate(dayKey()); displayTimer(); render(); renderHabits(); renderAvatar(); initCloud();
