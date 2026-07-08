const MS_PER_MINUTE = 60000;
const DAY_START_HOUR = 7;
const EVENING_START_HOUR = 17;
const NIGHT_START_HOUR = 1;

export const SHIFTS = [
  { key: "day", label: "7a – 5p", full: "Day 7am–5pm", start: DAY_START_HOUR, end: EVENING_START_HOUR },
  { key: "evening", label: "5p – 1a", full: "Evening 5pm–1am", start: EVENING_START_HOUR, end: NIGHT_START_HOUR },
  { key: "night", label: "1a – 7a", full: "Night 1am–7am", start: NIGHT_START_HOUR, end: DAY_START_HOUR },
];

export function currentShiftKey(d = new Date()) {
  const h = d.getHours();
  if (h >= DAY_START_HOUR && h < EVENING_START_HOUR) return "day";
  if (h >= EVENING_START_HOUR || h < NIGHT_START_HOUR) return "evening";
  return "night";
}

export function todayStr() {
  const d = new Date();
  const off = d.getTimezoneOffset();
  const local = new Date(d.getTime() - off * MS_PER_MINUTE);
  return local.toISOString().slice(0, 10);
}

export function prettyDate(str) {
  const [y, m, day] = str.split("-").map(Number);
  const d = new Date(y, m - 1, day);
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
