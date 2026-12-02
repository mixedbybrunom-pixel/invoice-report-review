/** Rules for the "driver of the month" star and for knowing when the delivery archive is out of date. */

export interface MonthlyDriverRow {
  month_start: string; // YYYY-MM-01
  driver_name: string;
  delivered: number | string;
  failed: number | string;
  boxes_delivered?: number | string | null;
}

export interface MonthAward {
  month: string; // YYYY-MM-01
  label: string;
  leaders: string[];
  delivered: number;
  /** Delivered / (delivered + failed) for a single leader, otherwise null. */
  rate: number | null;
  /** Driver(s) with the most boxes delivered in the same month, and that box count. */
  boxLeaders: string[];
  boxes: number;
}

/** Today's date in South Africa as YYYY-MM-DD. */
export function todayInJohannesburg(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export const monthStartOf = (iso: string): string => `${iso.slice(0, 7)}-01`;

export function monthLabel(monthStart: string): string {
  const [y, m] = monthStart.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-ZA', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** The most recent weekday before `iso` (deliveries run Monday to Friday). */
export function previousWeekday(iso: string): string {
  let day = addDays(iso, -1);
  for (;;) {
    const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
    if (dow !== 0 && dow !== 6) return day;
    day = addDays(day, -1);
  }
}

/** True when the archive has no delivery day from the last working day, so the admin should import a new report. */
export function isArchiveStale(lastArchiveDate: string | null, today: string = todayInJohannesburg()): boolean {
  if (!lastArchiveDate) return true;
  return lastArchiveDate < previousWeekday(today);
}

/** A month counts only once it has ended. The month we are in is never awarded. */
export function isCompletedMonth(monthStart: string, today: string = todayInJohannesburg()): boolean {
  return monthStart < monthStartOf(today);
}

/** Drivers with the highest value (above zero). Ties are shared. */
export function topBy<T>(rows: T[], value: (row: T) => number): { leaders: T[]; best: number } {
  const best = Math.max(0, ...rows.map(value));
  return { leaders: best > 0 ? rows.filter((r) => value(r) === best) : [], best };
}

export function leadersOf(rows: { name: string; delivered: number; failed: number }[]): { leaders: typeof rows; delivered: number } {
  const best = Math.max(0, ...rows.map((r) => r.delivered));
  return { leaders: best > 0 ? rows.filter((r) => r.delivered === best) : [], delivered: best };
}

/** The award for the most recent finished month that has deliveries, or null. */
export function latestMonthAward(rows: MonthlyDriverRow[], today: string = todayInJohannesburg()): MonthAward | null {
  const months = [...new Set(rows.map((r) => r.month_start))].filter((m) => isCompletedMonth(m, today)).sort().reverse();
  for (const month of months) {
    const drivers = rows
      .filter((r) => r.month_start === month)
      .map((r) => ({ name: r.driver_name, delivered: Number(r.delivered), failed: Number(r.failed), boxes: Number(r.boxes_delivered ?? 0) || 0 }));
    const { leaders, delivered } = leadersOf(drivers);
    if (!leaders.length) continue;
    const byBoxes = topBy(drivers, (d) => d.boxes);
    const confirmed = leaders[0].delivered + leaders[0].failed;
    return {
      month,
      label: monthLabel(month),
      leaders: leaders.map((l) => l.name),
      delivered,
      rate: leaders.length === 1 && confirmed ? leaders[0].delivered / confirmed : null,
      boxLeaders: byBoxes.leaders.map((l) => l.name),
      boxes: byBoxes.best,
    };
  }
  return null;
}
