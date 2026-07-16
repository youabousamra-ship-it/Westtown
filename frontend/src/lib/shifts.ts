export type ShiftKey = "day" | "evening" | "night";

export const SHIFTS: { key: ShiftKey; label: string; full: string }[] = [
  { key: "day", label: "7a – 5p", full: "Day 7am–5pm" },
  { key: "evening", label: "5p – 1a", full: "Evening 5pm–1am" },
  { key: "night", label: "1a – 7a", full: "Night 1am–7am" },
];

export function currentShiftKey(d = new Date()): ShiftKey {
  const h = d.getHours();
  if (h >= 7 && h < 17) return "day";
  if (h >= 17 || h < 1) return "evening";
  return "night";
}

export function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
    dt.getDate()
  ).padStart(2, "0")}`;
}

export function daysAgo(n: number): string {
  return addDays(todayStr(), -n);
}

export function prettyDate(str: string): string {
  const [y, m, day] = str.split("-").map(Number);
  const d = new Date(y, m - 1, day);
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
