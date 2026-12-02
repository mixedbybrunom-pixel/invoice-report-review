import { CalendarClock, UploadCloud } from 'lucide-react';
import { DriverStar } from '@/components/DriverStar';
import type { MonthAward } from '@/lib/driverAwards';

interface Props {
  award: MonthAward | null;
  isAdmin: boolean;
  stale: boolean;
  lastDate: string | null;
  onOpenHistory?: () => void;
}

function formatDay(iso: string | null): string {
  if (!iso) return 'no date yet';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** The star card for the last finished month, plus the reminder for the admin when the stats are behind. */
export function DriverOfTheMonth({ award, isAdmin, stale, lastDate, onOpenHistory }: Props) {
  return (
    <div className="space-y-3">
      {isAdmin && stale && (
        <div role="status" className="animate-fade-up flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <UploadCloud className="h-5 w-5 shrink-0" />
          <p className="min-w-0 flex-1">
            <b>Upload the latest delivery report to update the driver stats.</b> The stats currently run up to {formatDay(lastDate)}.
          </p>
          {onOpenHistory && <button onClick={onOpenHistory} className="btn-secondary h-9">Open Invoice history</button>}
        </div>
      )}
      {!isAdmin && stale && (
        <p className="flex items-center gap-2 text-xs text-ink-3"><CalendarClock className="h-3.5 w-3.5" /> Driver stats run up to {formatDay(lastDate)}. The admin updates them.</p>
      )}
      {award && (
        <div className="grid gap-3 md:grid-cols-2">
          <section className="animate-fade-up relative overflow-hidden rounded-2xl border border-amber-300/70 bg-gradient-to-br from-amber-50 via-surface to-surface p-4 shadow-card dark:border-amber-500/30 dark:from-amber-500/10 md:p-5" aria-label={`Driver of the month by delivered invoices, ${award.label}`}>
            <div className="flex items-center gap-4">
              <DriverStar size={64} />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                  {award.leaders.length > 1 ? 'Drivers of the month' : 'Driver of the month'} · {award.label}
                </p>
                <p className="mt-0.5 text-[11px] font-medium uppercase tracking-wide text-ink-3">Most delivered invoices</p>
                <p className="mt-0.5 truncate text-xl font-bold text-ink" title={award.leaders.join(', ')}>{award.leaders.join(' & ')}</p>
                <p className="mt-0.5 text-sm text-ink-2">
                  {award.delivered.toLocaleString()} delivered invoices{award.rate != null ? ` · ${Math.round(award.rate * 100)}% confirmed rate` : ''}
                </p>
              </div>
            </div>
          </section>
          {award.boxLeaders.length > 0 && (
            <section className="animate-fade-up relative overflow-hidden rounded-2xl border border-sky-300/70 bg-gradient-to-br from-sky-50 via-surface to-surface p-4 shadow-card dark:border-sky-500/30 dark:from-sky-500/10 md:p-5" aria-label={`Most boxes delivered, ${award.label}`}>
              <div className="flex items-center gap-4">
                <DriverStar size={64} variant="blue" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300">
                    {award.boxLeaders.length > 1 ? 'Most boxes delivered (tie)' : 'Most boxes delivered'} · {award.label}
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium uppercase tracking-wide text-ink-3">Most boxes on delivered invoices</p>
                  <p className="mt-0.5 truncate text-xl font-bold text-ink" title={award.boxLeaders.join(', ')}>{award.boxLeaders.join(' & ')}</p>
                  <p className="mt-0.5 text-sm text-ink-2">{award.boxes.toLocaleString()} boxes delivered</p>
                </div>
              </div>
            </section>
          )}
          <p className="text-xs text-ink-3 md:col-span-2">The month we are in is not counted until it ends.</p>
        </div>
      )}
    </div>
  );
}

