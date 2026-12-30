// Copyright 2026 Habit Ladder. Licensed under the Apache License, Version 2.0 (see LICENSE).
import {
  COLORS, PLANS, WEEKDAYS, addDays, countsByDay, dayKey, emptyState, fromKey, lastDays,
  missingHabits, monthGrid, newId, parseState, streak, toggleDay, weeklySummary,
} from './logic.js';

const KEY = 'habit-ladder';
const DOWNLOAD_PAGE = 'https://sites.google.com/view/habit-ladder/download';
const PRIVACY = 'https://sites.google.com/view/habit-ladder';
const SOURCE = 'https://github.com/ofalvai/HabitBuilder';

const view = document.getElementById('view');
const title = document.getElementById('title');
const toastBox = document.getElementById('toast');

let state = load();
let route = 'habits';
let month = null; // month shown on the Insights page
let installEvent = null;
let shownDay = today();

function today() { return dayKey(new Date()); }

function load() {
  const saved = localStorage.getItem(KEY);
  if (!saved) return emptyState();
  try {
    return parseState(saved);
  } catch {
    // Never overwrite data that cannot be read: keep a copy first.
    localStorage.setItem(`${KEY}-unreadable-${Date.now()}`, saved);
    return emptyState();
  }
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    toast('Could not save. Storage on this device is full or turned off.');
  }
}

function update(change) {
  change();
  save();
  render();
}

/** Builds an element. Text is always set as text, never as HTML. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'class') node.className = value;
    else if (key === 'value') node.value = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

let toastTimer;
function toast(message) {
  toastBox.textContent = message;
  toastBox.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastBox.classList.remove('show'), 3500);
}

const active = () => state.habits.filter((h) => !h.archived);
const longDate = (key) => fromKey(key).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' });
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function toggle(habit, day) {
  const adding = !habit.days.includes(day);
  const focusId = document.activeElement?.id;
  update(() => { habit.days = toggleDay(habit.days, day); });
  if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
  if (adding && day === today()) toast('Well done!');
}

// ---------- Dialogs ----------

function openDialog(heading, content, className = '') {
  const dialog = el('dialog', { class: className, 'aria-label': heading },
    el('header', {}, el('h2', {}, heading),
      el('button', { class: 'icon', type: 'button', 'aria-label': 'Close', onclick: () => dialog.close() }, '✕')),
    content);
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('mousedown', (e) => { if (e.target === dialog) dialog.close(); });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

function confirmDialog(heading, text, action, run) {
  const dialog = openDialog(heading, el('div', {},
    el('p', {}, text),
    el('div', { class: 'row end' },
      el('button', { type: 'button', class: 'text', onclick: () => dialog.close() }, 'Cancel'),
      el('button', { type: 'button', class: 'danger', onclick: () => { dialog.close(); run(); } }, action))));
}

function habitForm(habit) {
  const name = el('input', { id: 'habit-name', maxlength: 120, required: true, value: habit?.name ?? '', autocomplete: 'off' });
  const notes = el('textarea', { id: 'habit-notes', maxlength: 1000, rows: 3, value: habit?.notes ?? '' });
  const colors = el('fieldset', { class: 'colors' }, el('legend', {}, 'Colour'),
    COLORS.map((c) => el('label', { class: `swatch c-${c}` },
      el('input', { type: 'radio', name: 'color', value: c, checked: c === (habit?.color ?? 'Green'), 'aria-label': c }),
      el('span', {}))));
  const form = el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      const cleanName = name.value.trim();
      if (!cleanName) {
        name.setCustomValidity('Enter a name for the habit');
        name.reportValidity();
        return;
      }
      const values = { name: cleanName, notes: notes.value.trim(), color: form.elements.color.value };
      dialog.close();
      update(() => {
        if (habit) Object.assign(habit, values);
        else state.habits.push({ id: newId(), archived: false, days: [], ...values });
      });
      askToKeepData();
    },
  },
  el('label', { for: 'habit-name' }, 'Habit name'), name, colors,
  el('label', { for: 'habit-notes' }, 'Notes'), notes,
  el('p', { class: 'hint' }, 'Writing down when and where you will do it makes a habit easier to keep.'),
  el('div', { class: 'row end' }, el('button', { class: 'primary' }, habit ? 'Save' : 'Create habit')));
  name.addEventListener('input', () => name.setCustomValidity(''));
  const dialog = openDialog(habit ? 'Edit habit' : 'Create new habit', form);
  name.focus();
}

function move(habit, step) {
  const list = active();
  const other = list[list.indexOf(habit) + step];
  if (!other) return;
  update(() => {
    const a = state.habits.indexOf(habit);
    const b = state.habits.indexOf(other);
    [state.habits[a], state.habits[b]] = [other, habit];
  });
}

function habitDetails(habit) {
  let shown = new Date();
  const body = el('div', { class: `c-${habit.color}` });
  const draw = () => {
    const now = today();
    const week = lastDays(now, 7).filter((d) => habit.days.includes(d)).length;
    const position = active().indexOf(habit);
    const close = (run) => () => { dialog.close(); run(); };
    body.replaceChildren(
      ...(habit.notes ? [el('p', { class: 'notes' }, habit.notes)] : []),
      el('div', { class: 'stats' },
        stat(habit.days.length, 'times total'), stat(week, 'in the last 7 days'), stat(streak(habit.days, now), 'day streak')),
      calendar(shown, (d) => { shown = d; draw(); }, (cell) => {
        const done = habit.days.includes(cell.key);
        return el('button', {
          type: 'button', id: `cal-${cell.key}`, class: `day${done ? ' done' : ''}${cell.key === now ? ' today' : ''}`,
          disabled: cell.key > now, 'aria-pressed': String(done), 'aria-label': longDate(cell.key),
          onclick: () => { toggle(habit, cell.key); draw(); document.getElementById(`cal-${cell.key}`)?.focus(); },
        }, String(fromKey(cell.key).getDate()));
      }),
      el('p', { class: 'hint' }, 'Tap a day to tick it or untick it.'),
      el('div', { class: 'row wrap' },
        el('button', { type: 'button', class: 'primary', onclick: close(() => habitForm(habit)) }, 'Edit'),
        el('button', { type: 'button', disabled: position <= 0, onclick: () => { move(habit, -1); draw(); } }, 'Move up'),
        el('button', { type: 'button', disabled: position === active().length - 1, onclick: () => { move(habit, 1); draw(); } }, 'Move down'),
        el('button', {
          type: 'button',
          onclick: close(() => { update(() => { habit.archived = true; }); toast('Moved to the archive, under Settings.'); }),
        }, 'Archive')));
  };
  const dialog = openDialog(habit.name, body, 'details');
  draw();
}

const stat = (value, label) => el('div', {}, el('strong', {}, String(value)), el('span', {}, label));

function calendar(date, change, makeDay) {
  const year = date.getFullYear();
  const m = date.getMonth();
  const now = new Date();
  const isCurrent = year === now.getFullYear() && m === now.getMonth();
  return el('div', { class: 'calendar' },
    el('div', { class: 'month' },
      el('button', { type: 'button', class: 'icon', 'aria-label': 'Previous month', onclick: () => change(new Date(year, m - 1, 1)) }, '‹'),
      el('span', { 'aria-live': 'polite' }, date.toLocaleDateString('en', { month: 'long', year: 'numeric' })),
      el('button', { type: 'button', class: 'icon', 'aria-label': 'Next month', disabled: isCurrent, onclick: () => change(new Date(year, m + 1, 1)) }, '›')),
    el('div', { class: 'grid' },
      WEEKDAYS.map((d) => el('span', { class: 'weekday' }, d.slice(0, 3))),
      monthGrid(year, m).map((cell) => (cell.inMonth ? makeDay(cell) : el('span', {})))));
}

// ---------- Pages ----------

function habitsPage() {
  const list = active();
  const now = today();
  if (!list.length) {
    return el('div', {}, installCard(), el('section', { class: 'empty' },
      el('img', { src: 'icons/icon-192.png', alt: '', width: 96, height: 96 }),
      el('h2', {}, 'Start with one small step'),
      el('p', {}, "You don't have any habits yet."),
      el('button', { class: 'primary', onclick: () => go('plans') }, 'Start with a ready-made plan'),
      el('button', { onclick: () => habitForm() }, 'Create your first habit')));
  }
  const days = lastDays(now, 5);
  return el('div', {}, installCard(),
    el('div', { class: 'cards' }, list.map((h) => {
      const run = streak(h.days, now);
      return el('article', { class: `habit c-${h.color}` },
        el('button', { class: 'name', id: `name-${h.id}`, onclick: () => habitDetails(h) },
          el('span', { class: 'habit-title' }, h.name),
          el('span', { class: 'sub' }, `${h.days.length} total · ${run ? `${run} day streak` : 'Start today'}`)),
        el('div', { class: 'ticks' }, days.map((d) => {
          const done = h.days.includes(d);
          return el('div', {},
            el('span', { class: 'date', 'aria-hidden': 'true' }, WEEKDAYS[fromKey(d).getDay()].slice(0, 3), el('b', {}, String(fromKey(d).getDate()))),
            el('button', {
              id: `t-${h.id}-${d}`, class: `tick${done ? ' done' : ''}${d === now ? ' today' : ''}`,
              'aria-pressed': String(done), 'aria-label': `${h.name}, ${d === now ? 'today' : longDate(d)}`,
              onclick: () => toggle(h, d),
            }, done ? '✓' : ''));
        })));
    })),
    el('div', { class: 'row center wrap' },
      el('button', { class: 'primary', onclick: () => habitForm() }, '+ Create new habit'),
      el('button', { onclick: () => go('plans') }, 'Habit plans')));
}

function plansPage() {
  return el('div', {},
    el('p', { class: 'lead' }, 'Pick a plan to add three small habits at once. You can edit or archive any of them later.'),
    el('div', { class: 'cards' }, PLANS.map((plan) => {
      const missing = missingHabits(plan, state.habits.map((h) => h.name));
      return el('article', { class: 'panel' },
        el('h2', {}, plan.title), el('p', {}, plan.description),
        el('ul', {}, plan.habits.map((h) => el('li', { class: `c-${h.color}` }, h.name))),
        el('button', {
          class: 'primary', disabled: !missing.length,
          onclick: () => {
            update(() => state.habits.push(...missing.map((h) => ({ id: newId(), archived: false, days: [], ...h }))));
            toast(`${plan.title} added to My habits.`);
            askToKeepData();
          },
        }, missing.length ? 'Add plan' : 'Added'));
    })));
}

function insightsPage() {
  const now = today();
  const s = weeklySummary(state.habits, now);
  const counts = countsByDay(state.habits);
  const max = Math.max(1, ...counts.values());
  const shown = month ?? new Date();
  const top = state.habits.filter((h) => h.days.length).sort((a, b) => b.days.length - a.days.length).slice(0, 5);
  const compare = s.difference === 0 ? 'Same as the week before'
    : `${Math.abs(s.difference)} ${s.difference > 0 ? 'more' : 'fewer'} than the week before`;
  return el('div', { class: 'cards' },
    el('section', { class: 'panel' }, el('h2', {}, 'Your last 7 days'),
      s.completed
        ? [el('p', { class: 'big' }, `${plural(s.completed, 'habit')} completed`), el('p', {}, compare),
          el('p', {}, `Active on ${s.activeDays} of 7 days`), el('p', {}, `Best day: ${s.bestDay}`)]
        : [el('p', {}, 'Nothing completed in the last 7 days. One small step today is enough to start.')]),
    el('section', { class: 'panel' }, el('h2', {}, 'Top habits'),
      top.length
        ? el('ol', { class: 'top' }, top.map((h) => el('li', { class: `c-${h.color}` },
          el('span', {}, h.name), el('b', {}, String(h.days.length)),
          el('progress', { max: top[0].days.length, value: h.days.length, 'aria-hidden': 'true' }))))
        : el('p', {}, 'Tick off a habit at least once to see it here.')),
    el('section', { class: 'panel wide' }, el('h2', {}, 'Heatmap'),
      calendar(shown, (d) => { month = d; render(); }, (cell) => {
        const n = counts.get(cell.key) || 0;
        const level = n ? Math.ceil((n / max) * 4) : 0;
        return el('span', {
          class: `day heat${level}${cell.key === now ? ' today' : ''}`, role: 'img',
          title: `${plural(n, 'habit')} done`, 'aria-label': `${longDate(cell.key)}: ${plural(n, 'habit')} done`,
        }, String(fromKey(cell.key).getDate()));
      }),
      el('p', { class: 'hint' }, 'Darker days mean more completed habits.')));
}

function settingsPage() {
  const archived = state.habits.filter((h) => h.archived);
  const theme = el('select', { id: 'theme', onchange: (e) => update(() => { state.theme = e.target.value; }) },
    [['system', 'Same as device'], ['light', 'Light'], ['dark', 'Dark']].map(([v, label]) =>
      el('option', { value: v, selected: v === state.theme }, label)));
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: restore });
  return el('div', { class: 'cards' }, installCard(true),
    el('section', { class: 'panel' }, el('h2', {}, 'Theme'), el('label', { for: 'theme' }, 'Colours'), theme),
    el('section', { class: 'panel' }, el('h2', {}, 'Backup and restore'),
      el('p', {}, 'Your habits are saved only in this browser, on this device. Clearing browser data deletes them, so save a backup from time to time.'),
      el('div', { class: 'row wrap' },
        el('button', { class: 'primary', onclick: backup }, 'Save a backup'),
        el('button', { onclick: () => file.click() }, 'Restore a backup'), file)),
    el('section', { class: 'panel' }, el('h2', {}, 'Archived habits'),
      archived.length ? archived.map((h) => el('div', { class: 'archived' }, el('span', {}, h.name),
        el('div', { class: 'row' },
          el('button', { 'aria-label': `Unarchive ${h.name}`, onclick: () => update(() => { h.archived = false; }) }, 'Unarchive'),
          el('button', {
            class: 'danger', 'aria-label': `Delete ${h.name}`,
            onclick: () => confirmDialog('Delete habit?', `"${h.name}" and its history will be lost. This cannot be undone.`, 'Delete forever',
              () => update(() => { state.habits = state.habits.filter((x) => x !== h); })),
          }, 'Delete'))))
        : el('p', {}, 'Habits you archive appear here. You can bring them back at any time.')),
    el('section', { class: 'panel' }, el('h2', {}, 'About'),
      el('div', { class: 'links' },
        el('button', { onclick: share }, 'Share this app'),
        link(DOWNLOAD_PAGE, 'Get it for Android'), link(PRIVACY, 'Privacy policy'),
        link(SOURCE, 'Based on Habit Builder by Olivér Falvai'), link('LICENSE', 'Apache 2.0 licence'), link('NOTICE', 'Notices'))));
}

const link = (href, text) => el('a', { href, target: '_blank', rel: 'noopener' }, text);

// ---------- Install, share, backup ----------

const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function installCard(always = false) {
  if (installed() || (!always && localStorage.getItem(`${KEY}-hide-install`))) return null;
  let text;
  if (isIos()) text = 'Tap the Share button in Safari, then Add to Home Screen. Do this first and open the app from there: habits you add in Safari do not move across.';
  else if (installEvent) text = 'Install Habit Ladder on this device to open it like any other app.';
  else text = 'In Chrome or Edge, use the install button in the address bar. In other browsers, bookmark this page.';
  return el('section', { class: 'panel install' }, el('h2', {}, isIos() ? 'Add it to your iPhone or iPad' : 'Install the app'), el('p', {}, text),
    el('div', { class: 'row' },
      installEvent && el('button', {
        class: 'primary',
        onclick: async () => {
          const event = installEvent;
          installEvent = null;
          await event.prompt();
          render();
        },
      }, 'Install'),
      !always && el('button', { class: 'text', onclick: () => { localStorage.setItem(`${KEY}-hide-install`, '1'); render(); } }, 'Not now')));
}

async function share() {
  const text = "I'm building better habits with Habit Ladder, one small step a day. Try it:";
  try {
    if (navigator.share) await navigator.share({ title: 'Habit Ladder', text, url: DOWNLOAD_PAGE });
    else {
      await navigator.clipboard.writeText(`${text} ${DOWNLOAD_PAGE}`);
      toast('Link copied. Paste it in a message.');
    }
  } catch (e) {
    if (e.name !== 'AbortError') toast(`Share this link: ${DOWNLOAD_PAGE}`);
  }
}

function backup() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' }));
  const a = el('a', { href: url, download: `habit-ladder-${today()}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function restore(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let next;
  try {
    next = parseState(await file.text());
  } catch {
    toast('This file is not a Habit Ladder web backup.');
    return;
  }
  const run = () => { update(() => { state = next; }); toast(`Restored ${plural(next.habits.length, 'habit')}.`); };
  if (state.habits.length) {
    confirmDialog('Replace your habits?', `The backup has ${plural(next.habits.length, 'habit')}. It replaces everything in the app now.`, 'Replace', run);
  } else run();
}

/** Asks the browser not to clear the data by itself when space is low. */
function askToKeepData() { navigator.storage?.persist?.().catch(() => {}); }

// ---------- Start ----------

const PAGES = {
  habits: ['My habits', habitsPage], plans: ['Habit plans', plansPage],
  insights: ['Insights', insightsPage], settings: ['Settings', settingsPage],
};

function go(to) {
  if (location.hash === `#${to}`) render();
  else location.hash = to;
}

function render() {
  shownDay = today();
  document.documentElement.dataset.theme = state.theme;
  title.textContent = PAGES[route][0];
  for (const a of document.querySelectorAll('nav a')) {
    if (a.hash === `#${route}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  view.replaceChildren(PAGES[route][1]());
}

function openRoute() {
  const wanted = location.hash.slice(1);
  route = Object.hasOwn(PAGES, wanted) ? wanted : 'habits';
  month = null;
  document.querySelectorAll('dialog').forEach((d) => d.close());
  render();
  scrollTo(0, 0);
}

addEventListener('hashchange', openRoute);
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; render(); });
addEventListener('appinstalled', () => { installEvent = null; render(); });
// Another tab changed the habits.
addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  state = load();
  document.querySelectorAll('dialog').forEach((d) => d.close());
  render();
});
// A new day started while the app was open.
const checkDay = () => { if (shownDay !== today() && !document.querySelector('dialog')) render(); };
document.addEventListener('visibilitychange', checkDay);
setInterval(checkDay, 60000);

openRoute();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
