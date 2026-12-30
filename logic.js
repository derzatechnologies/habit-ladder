// Copyright 2026 Habit Ladder. Licensed under the Apache License, Version 2.0 (see LICENSE).
// Pure functions: no page access here, so they can be tested with Node.

export const COLORS = ['Green', 'Blue', 'Yellow', 'Red', 'Cyan', 'Pink'];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const habit = (name, color, notes) => ({ name, color, notes });

export const PLANS = [
  {
    title: 'Healthy basics', description: 'Simple daily steps to look after your body.', habits: [
      habit('Drink a glass of water after waking up', 'Blue', 'Keep a glass next to your bed.'),
      habit('Walk for 10 minutes', 'Green', 'Right after lunch is a good time.'),
      habit('Eat one portion of fruit or vegetables', 'Red', 'Add it to a meal you already eat.'),
    ],
  },
  {
    title: 'Study and focus', description: 'Short sessions that add up before exams.', habits: [
      habit('Study for 25 minutes', 'Blue', 'Put your phone in another room.'),
      habit("Review today's notes", 'Cyan', 'Five minutes before dinner is enough.'),
      habit('Read 5 pages', 'Yellow', 'Leave the book somewhere you will see it.'),
    ],
  },
  {
    title: 'Money and saving', description: 'Notice where your money goes and keep a little.', habits: [
      habit('Write down what I spent', 'Yellow', 'Do it in the evening, every small amount counts.'),
      habit('Put a small amount aside', 'Green', 'Pick an amount you will not miss.'),
      habit("Skip one thing I don't need", 'Pink', 'Wait a day before buying it.'),
    ],
  },
  {
    title: 'Prayer and gratitude', description: 'Quiet moments at the start and end of the day.', habits: [
      habit('Morning prayer or quiet time', 'Yellow', 'Before looking at your phone.'),
      habit('Read a short passage', 'Cyan', 'One page of a text that matters to you.'),
      habit("Name three things I'm grateful for", 'Pink', 'Just before going to sleep.'),
    ],
  },
  {
    title: 'Better sleep', description: 'Wind down so tomorrow starts well.', habits: [
      habit('Put the phone away 30 minutes before bed', 'Cyan', 'Charge it away from the bed.'),
      habit('Prepare clothes for tomorrow', 'Green', 'One less decision in the morning.'),
      habit('Go to bed on time', 'Blue', 'Choose a time you can keep every day.'),
    ],
  },
];

const pad = (n) => String(n).padStart(2, '0');

/** Local calendar day as YYYY-MM-DD. */
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Noon avoids problems on days when the clocks change. */
export const fromKey = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

export const addDays = (key, n) => {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};

export const lastDays = (today, n) => Array.from({ length: n }, (_, i) => addDays(today, i - n + 1));

/** Days in a row up to today. A day that is not finished yet does not break the streak. */
export function streak(days, today) {
  const done = new Set(days);
  let day = done.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (done.has(day)) {
    count++;
    day = addDays(day, -1);
  }
  return count;
}

export const toggleDay = (days, day) =>
  (days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort());

export function countsByDay(habits) {
  const counts = new Map();
  for (const h of habits) for (const d of h.days) counts.set(d, (counts.get(d) || 0) + 1);
  return counts;
}

/** The last 7 days including today, compared with the 7 days before. */
export function weeklySummary(habits, today) {
  const counts = countsByDay(habits);
  const days = lastDays(today, 14).map((day) => ({ day, count: counts.get(day) || 0 }));
  const sum = (list) => list.reduce((total, d) => total + d.count, 0);
  const week = days.slice(7);
  const best = week.reduce((a, b) => (b.count > a.count ? b : a));
  const completed = sum(week);
  return {
    completed,
    difference: completed - sum(days.slice(0, 7)),
    activeDays: week.filter((d) => d.count > 0).length,
    bestDay: best.count > 0 ? WEEKDAYS[fromKey(best.day).getDay()] : null,
  };
}

/** Six or fewer weeks, Sunday first, covering the month. */
export function monthGrid(year, month) {
  const first = new Date(year, month, 1, 12);
  const start = addDays(dayKey(first), -first.getDay());
  const daysInMonth = new Date(year, month + 1, 0, 12).getDate();
  const cells = Math.ceil((first.getDay() + daysInMonth) / 7) * 7;
  return Array.from({ length: cells }, (_, i) => {
    const key = addDays(start, i);
    return { key, inMonth: fromKey(key).getMonth() === first.getMonth() };
  });
}

/** Habits of the plan that the user does not have yet. */
export function missingHabits(plan, names) {
  const existing = new Set(names.map((n) => n.trim().toLowerCase()));
  return plan.habits.filter((h) => !existing.has(h.name.toLowerCase()));
}

export const emptyState = () => ({ version: 1, theme: 'system', habits: [] });

const isDay = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && dayKey(fromKey(d)) === d;

/** Reads saved data or a backup file. Throws if it is not Habit Ladder data. */
export function parseState(text) {
  const data = JSON.parse(text);
  if (!data || typeof data !== 'object' || !Array.isArray(data.habits)) throw new Error('Not a Habit Ladder backup');
  if (data.version !== 1) throw new Error('Unknown backup version');
  const ids = new Set();
  const habits = data.habits.map((h) => {
    if (!h || typeof h.name !== 'string' || !h.name.trim()) throw new Error('Invalid habit');
    let id = typeof h.id === 'string' && h.id ? h.id : '';
    if (!id || ids.has(id)) id = newId();
    ids.add(id);
    return {
      id,
      name: h.name.trim().slice(0, 120),
      notes: typeof h.notes === 'string' ? h.notes.slice(0, 1000) : '',
      color: COLORS.includes(h.color) ? h.color : 'Green',
      archived: h.archived === true,
      days: [...new Set((Array.isArray(h.days) ? h.days : []).filter(isDay))].sort(),
    };
  });
  return { version: 1, theme: ['light', 'dark'].includes(data.theme) ? data.theme : 'system', habits };
}

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
