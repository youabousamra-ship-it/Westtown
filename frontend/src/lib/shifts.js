export const SHIFTS = [
  { key: "day", label: "7a – 5p", full: "Day 7am–5pm", start: 7, end: 17 },
  { key: "evening", label: "5p – 1a", full: "Evening 5pm–1am", start: 17, end: 1 },
  { key: "night", label: "1a – 7a", full: "Night 1am–7am", start: 1, end: 7 },
];

export function currentShiftKey(d = new Date()) {
  const h = d.getHours();
  if (h >= 7 && h < 17) return "day";
  if (h >= 17 || h < 1) return "evening";
  return "night";
}

export function todayStr() {
  const d = new Date();
  const off = d.getTimezoneOffset();
  const local = new Date(d.getTime() - off * 60000);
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
