import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { supabase } from '@/lib/supabase';
import { monthLabel } from '@/lib/driverAwards';
import { nextMonthStart, summariseDriverEvents, type DriverEvent } from '@/lib/driverDetail';

const PAGE = 1000;

/** Day-by-day delivered invoices, boxes and failed deliveries for one driver in one month. */
export function DriverDetailModal({ driver, months, initialMonth, onClose }: { driver: string; months: string[]; initialMonth: string; onClose: () => void }) {
  const [month, setMonth] = useState(initialMonth);
  const [events, setEvents] = useState<DriverEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true); setError('');
      try {
        const all: DriverEvent[] = [];
        for (let from = 0; ; from += PAGE) {
          const { data, error: queryError } = await supabase
            .from('invoice_archive_events')
            .select('delivery_date, outcome, quantity, invoice_no, customer_name')
            .eq('driver_name', driver)
            .gte('delivery_date', month)
            .lt('delivery_date', nextMonthStart(month))
            .order('delivery_date')
            .order('event_key')
            .range(from, from + PAGE - 1);
          if (queryError) throw new Error(queryError.message);
          const rows = (data ?? []) as DriverEvent[];
          all.push(...rows);
          if (rows.length < PAGE) break;
        }
        if (active) setEvents(all);
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Could not load this driver.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [driver, month]);

  const detail = useMemo(() => summariseDriverEvents(events), [events]);
  const confirmed = detail.totals.delivered + detail.totals.failed;

  return (
    <Modal title={driver} subtitle={`${monthLabel(month)} · delivered invoices, boxes and failed deliveries by day`} onClose={onClose} width="xl">
      <div className="space-y-5">
        <label className="flex items-center gap-2 text-sm">
          <span className="text-ink-3">Month</span>
          <select value={month} onChange={(e) => setMonth(e.target.value)} className="h-10 rounded-lg border border-line bg-surface px-3 text-sm">
            {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
        </label>
        {error && <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">{error}</div>}
        {loading ? <div className="flex items-center gap-2 text-sm text-ink-2"><Loader2 className="h-4 w-4 animate-spin" />Loading…</div> : !detail.days.length ? <p className="text-sm text-ink-3">No deliveries for this driver in {monthLabel(month)}.</p> : <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <div className="rounded-xl bg-surface-2 p-3"><p className="text-xs text-ink-3">Days worked</p><p className="mt-1 text-xl font-semibold">{detail.totals.days}</p></div>
            <div className="rounded-xl bg-surface-2 p-3"><p className="text-xs text-ink-3">Delivered invoices</p><p className="mt-1 text-xl font-semibold text-emerald-700 dark:text-emerald-300">{detail.totals.delivered.toLocaleString()}</p></div>
            <div className="rounded-xl bg-surface-2 p-3"><p className="text-xs text-ink-3">Boxes delivered</p><p className="mt-1 text-xl font-semibold">{detail.totals.boxes.toLocaleString()}</p></div>
            <div className="rounded-xl bg-surface-2 p-3"><p className="text-xs text-ink-3">Failed</p><p className="mt-1 text-xl font-semibold text-red-700 dark:text-red-300">{detail.totals.failed.toLocaleString()}</p></div>
            <div className="rounded-xl bg-surface-2 p-3"><p className="text-xs text-ink-3">Confirmed rate</p><p className="mt-1 text-xl font-semibold">{confirmed ? `${Math.round((detail.totals.delivered / confirmed) * 100)}%` : '—'}</p></div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] text-sm">
              <thead><tr className="text-left text-xs text-ink-3"><th className="py-2 font-medium">Date</th><th className="px-3 py-2 text-right font-medium">Delivered</th><th className="px-3 py-2 text-right font-medium">Boxes</th><th className="px-3 py-2 text-right font-medium">Failed</th><th className="py-2 text-right font-medium">Unconfirmed</th></tr></thead>
              <tbody>{detail.days.map((day) => <tr key={day.date} className="border-t border-line">
                <th className="py-2 text-left font-medium">{new Date(`${day.date}T00:00:00Z`).toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}</th>
                <td className="px-3 py-2 text-right tabular-nums">{day.delivered.toLocaleString()}</td>
                <td className="px-3 py-2 text-right tabular-nums">{day.boxes.toLocaleString()}</td>
                <td className="px-3 py-2 text-right tabular-nums">{day.failed.toLocaleString()}</td>
                <td className="py-2 text-right tabular-nums">{day.other.toLocaleString()}</td>
              </tr>)}</tbody>
            </table>
          </div>
          {detail.failedInvoices.length > 0 && <div>
            <h4 className="text-sm font-semibold">Failed deliveries</h4>
            <ul className="mt-2 divide-y divide-line rounded-xl border border-line text-sm">
              {detail.failedInvoices.map((f) => <li key={`${f.date}-${f.invoice}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"><span><b>{f.invoice}</b> <span className="text-ink-3">{f.customer}</span></span><span className="text-xs text-ink-3">{f.date}</span></li>)}
            </ul>
          </div>}
        </>}
      </div>
    </Modal>
  );
}
