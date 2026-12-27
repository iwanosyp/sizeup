// Times on screen (D31). Every time the app shows goes through here, in the phone's own time
// zone. A source's time is turned into an instant (ms) when it is read, using that source's own
// zone: Open-Meteo and CFA send Unix times, DEA sends UTC, DTP sends Melbourne time with no offset.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function ago(from: number, now = Date.now()): string {
  const m = Math.floor((now - from) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} h ${m % 60} min ago` : `${Math.floor(h / 24)} days ago`;
}

/** The time of day on this phone, "08:32". For times within the next or last few hours. */
export function clock(t: number): string {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * When something happened, on this phone's clock, with the day once it isn't today:
 * "08:32", "yesterday, 21:40", "24 Nov, 08:32", "1 Mar 2025, 17:05". For times that can be days old.
 */
export function when(t: number, now = Date.now()): string {
  const d = new Date(t), n = new Date(now);
  if (d.toDateString() === n.toDateString()) return clock(t);
  if (d.toDateString() === new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1).toDateString()) return `yesterday, ${clock(t)}`;
  const year = d.getFullYear() === n.getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${year}, ${clock(t)}`;
}

/** The day, never "today": "27 Dec", or "27 Dec 2025" in another year. For what must not read as current. */
export function dayOf(t: number, now = Date.now()): string {
  const d = new Date(t);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`}`;
}

/** The day and the time, always both: "27 Dec, 14:10". */
export const dated = (t: number, now = Date.now()): string => `${dayOf(t, now)}, ${clock(t)}`;

/** Day of the month of the first Sunday in a month (month 1 to 12). */
const firstSunday = (y: number, m: number) => 1 + ((7 - new Date(Date.UTC(y, m - 1, 1)).getUTCDay()) % 7);

/**
 * A Melbourne wall-clock time with no offset, such as DTP's 2026-11-24T08:32:11, as an instant.
 * Victoria's daylight saving: from 2 am on the first Sunday in October to 3 am on the first
 * Sunday in April (UTC+11), otherwise UTC+10. In the repeated hour in April, the first is taken.
 * Null if it isn't a time.
 */
export function fromMelbourne(s: string): number | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)(?::(\d\d))?/.exec(s.trim());
  if (!m) return null;
  const [y, mo, d, h, mi, se] = m.slice(1).map((x) => Number(x ?? 0));
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const dst = mo > 10 || mo < 4
    || (mo === 10 && (d > firstSunday(y, 10) || (d === firstSunday(y, 10) && h >= 2)))
    || (mo === 4 && (d < firstSunday(y, 4) || (d === firstSunday(y, 4) && h < 3)));
  return Date.UTC(y, mo - 1, d, h, mi, se) - (dst ? 11 : 10) * 3_600_000;
}
