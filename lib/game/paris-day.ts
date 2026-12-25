const parisDayFormatter = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
});
const parisOffsetFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Europe/Paris", timeZoneName: "longOffset",
});

export function nextParisMidnight(startsAt: string) {
  const start = Date.parse(startsAt);
  if (!Number.isFinite(start)) return NaN;
  const parts = Object.fromEntries(parisDayFormatter.formatToParts(start).map(part => [part.type, part.value]));
  const nextDay = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + 1);
  // Paris changes its clock after local midnight, so this offset is also the
  // offset at the beginning of that date, including both DST transition days.
  const offset = parisOffsetFormatter.formatToParts(nextDay).find(part => part.type === "timeZoneName")!.value.replace("GMT", "");
  return Date.parse(new Date(nextDay).toISOString().slice(0, 10) + "T00:00:00" + offset);
}

export function isSameParisDay(first: number, second: number) {
  return parisDayFormatter.format(first) === parisDayFormatter.format(second);
}
