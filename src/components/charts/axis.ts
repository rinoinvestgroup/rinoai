/**
 * Which day labels to draw on a date axis: roughly one per 110px, plus the last day.
 * A regular label too close to the last one is skipped so the two don't overlap.
 */
export function showDayLabel(i: number, count: number, width: number) {
  const every = Math.ceil(count / Math.max(3, Math.floor(width / 110)));
  if (i === count - 1) return true;
  return i % every === 0 && count - 1 - i >= every / 2;
}
