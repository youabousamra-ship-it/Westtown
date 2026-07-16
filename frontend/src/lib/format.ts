// Currency + small helpers. Hermes has limited Intl, so format manually.
export function money(n: number | string | null | undefined): string {
  const v = Number(n) || 0;
  const neg = v < 0;
  const abs = Math.abs(v);
  const [intPart, decPart] = abs.toFixed(2).split(".");
  const withCommas = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}$${withCommas}.${decPart}`;
}

export function genId(): string {
  return (
    Date.now().toString(36) +
    Math.random().toString(36).slice(2, 10)
  );
}
