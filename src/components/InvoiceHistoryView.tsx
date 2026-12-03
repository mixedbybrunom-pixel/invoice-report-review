import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { AlertCircle, BarChart3, CheckCircle2, ChevronRight, Clock3, Database, Download, FileUp, Loader2, Search, XCircle } from 'lucide-react';
import { readReport } from '@/lib/workbook';
import { normalizeAccountKey } from '@/lib/rules';
import { parseDeliveryDate } from '@/lib/drivers';
import { baseKeyOf, collapseArchiveLines } from '@/lib/archiveKeys';
import { supabase } from '@/lib/supabase';
import { Modal } from '@/components/ui/Modal';
import { DriverDetailModal } from '@/components/DriverDetailModal';
import { exportDriverTable } from '@/lib/driverExport';
import { DriverStar } from '@/components/DriverStar';
import { isCompletedMonth, monthLabel } from '@/lib/driverAwards';

type ArchiveEvent = {
  event_key: string; invoice_no: string; account_no: string; customer_name: string;
  customer_address: string; document_id: string; delivery_date: string; driver_name: string;
  vehicle: string; weight: number | null; quantity: number | null; details: string;
  source_report_name: string;
  outcome: 'delivered' | 'failed' | 'other';
};
type ArchiveWrite = Omit<ArchiveEvent, 'event_key' | 'outcome'>;
type ArchiveUpsert = ArchiveWrite & Pick<ArchiveEvent, 'event_key'>;
type DriverStats = {
  driver_name: string;
  delivery_records: number;
  invoices: number;
  delivered: number;
  failed: number;
  unconfirmed: number;
  boxes_delivered: number;
};
type MonthlyDriverStats = DriverStats & { month_start: string };

const DRIVER_STATS_CACHE_KEY = 'invoice-db-driver-stats-v3';
const DRIVER_STATS_CACHE_TTL = 10 * 60 * 1000;

function readDriverStatsCache(): { stats: DriverStats[]; monthly: MonthlyDriverStats[]; savedAt: number } | null {
  try {
    const cached = JSON.parse(sessionStorage.getItem(DRIVER_STATS_CACHE_KEY) ?? 'null') as { stats?: DriverStats[]; monthly?: MonthlyDriverStats[]; savedAt?: number } | null;
    if (!cached || !Array.isArray(cached.stats) || !Array.isArray(cached.monthly) || typeof cached.savedAt !== 'number' || Date.now() - cached.savedAt > DRIVER_STATS_CACHE_TTL) return null;
    return { stats: cached.stats, monthly: cached.monthly, savedAt: cached.savedAt };
  } catch {
    return null;
  }
}

function readActiveTab(): 'invoices' | 'drivers' {
  try { return sessionStorage.getItem('invoice-db-active-tab') === 'drivers' ? 'drivers' : 'invoices'; }
  catch { return 'invoices'; }
}

const str = (v: unknown) => String(v ?? '').trim();
// The archive report is already cleaned, so any non-empty invoice number is accepted.

function dateInJohannesburgDaysAgo(days: number) {
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Africa/Johannesburg' }));
  now.setHours(0, 0, 0, 0);
  now.setDate(now.getDate() - days);
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

async function makeEventKey(row: Omit<ArchiveEvent, 'event_key' | 'outcome'>, keySuffix = '') {
  const stable = baseKeyOf(row) + keySuffix;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(stable));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function InvoiceHistoryView({ notify, isAdmin, onArchiveChanged }: { notify: (message: string, kind?: 'success' | 'error', detail?: string) => void; isAdmin: boolean; onArchiveChanged?: () => void }) {
  const initialDriverCache = readDriverStatsCache();
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'invoices' | 'drivers'>(readActiveTab);
  const [events, setEvents] = useState<ArchiveEvent[]>([]);
  const [driverStats, setDriverStats] = useState<DriverStats[]>(initialDriverCache?.stats ?? []);
  const [monthlyDriverStats, setMonthlyDriverStats] = useState<MonthlyDriverStats[]>(initialDriverCache?.monthly ?? []);
  const [driverQuery, setDriverQuery] = useState('');
  const [period, setPeriod] = useState<string>('all');
  const [detailDriver, setDetailDriver] = useState<string | null>(null);
  const [driverLoading, setDriverLoading] = useState(false);
  const [driverLoadError, setDriverLoadError] = useState('');
  const [driverLoadedFor, setDriverLoadedFor] = useState<string | null>(initialDriverCache ? '0:0' : null);
  const [driverRefreshToken, setDriverRefreshToken] = useState(0);
  const [selectedInvoice, setSelectedInvoice] = useState<ArchiveEvent[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [refreshToken, setRefreshToken] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try { sessionStorage.setItem('invoice-db-active-tab', activeTab); } catch { /* Keep navigation usable when storage is unavailable. */ }
  }, [activeTab]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true); setLoadError('');
      const q = query.trim();
      const columns = ['invoice_no', 'account_no', 'customer_name'] as const;
      const results = await Promise.all(columns.map((column) => supabase.from('invoice_archive_events').select('*').ilike(column, `%${q}%`).order('delivery_date', { ascending: false }).limit(q ? 100 : 200)));
      if (!active) return;
      const error = results.find((result) => result.error)?.error;
      if (error) setLoadError(error.message.includes('invoice_archive_events') ? 'Invoice history is not initialized yet. Apply the invoice archive database migration, then reload.' : error.message);
      else {
        const merged = new Map<string, ArchiveEvent>();
        for (const result of results) for (const row of result.data ?? []) merged.set(row.event_key, row as ArchiveEvent);
        setEvents([...merged.values()].sort((a, b) => b.delivery_date.localeCompare(a.delivery_date)).slice(0, 200));
      }
      setLoading(false);
    };
    const timer = window.setTimeout(() => { void load(); }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query, refreshToken]);

  useEffect(() => {
    const loadKey = `${refreshToken}:${driverRefreshToken}`;
    if (activeTab !== 'drivers' || driverLoadedFor === loadKey) return;
    let active = true;
    const loadAllDriverEvents = async () => {
      setDriverLoading(true);
      setDriverLoadError('');
      try {
        const [overallResult, monthlyResult] = await Promise.all([
          supabase.rpc('invoice_archive_driver_stats'),
          supabase.rpc('invoice_archive_monthly_driver_stats'),
        ]);
        if (overallResult.error) throw overallResult.error;
        if (monthlyResult.error) throw monthlyResult.error;
        if (active) {
          const summary = (overallResult.data ?? []) as DriverStats[];
          const monthly = (monthlyResult.data ?? []) as MonthlyDriverStats[];
          setDriverStats(summary);
          setMonthlyDriverStats(monthly);
          try { sessionStorage.setItem(DRIVER_STATS_CACHE_KEY, JSON.stringify({ stats: summary, monthly, savedAt: Date.now() })); } catch { /* Session storage can be unavailable in private browsing. */ }
          setDriverLoadedFor(loadKey);
        }
      } catch (error) {
        if (active) setDriverLoadError(error instanceof Error ? error.message : 'Could not load archived delivery records.');
      } finally {
        if (active) setDriverLoading(false);
      }
    };
    void loadAllDriverEvents();
    return () => { active = false; };
  }, [activeTab, driverLoadedFor, driverRefreshToken, refreshToken]);

  const grouped = useMemo(() => {
    const map = new Map<string, ArchiveEvent[]>();
    for (const event of events) {
      const key = `${event.account_no}\u0000${event.invoice_no}`;
      map.set(key, [...(map.get(key) ?? []), event]);
    }
    return [...map.values()].map((group) => group.sort((a, b) => b.delivery_date.localeCompare(a.delivery_date)));
  }, [events]);

  const driverRows = useMemo(() => {
    return driverStats.map((driver) => ({
      name: driver.driver_name,
      deliveries: Number(driver.delivery_records),
      invoices: Number(driver.invoices),
      delivered: Number(driver.delivered),
      failed: Number(driver.failed),
      unconfirmed: Number(driver.unconfirmed),
      boxes: Number(driver.boxes_delivered ?? 0),
      rate: Number(driver.delivered) + Number(driver.failed) ? Number(driver.delivered) / (Number(driver.delivered) + Number(driver.failed)) : null,
    })).sort((a, b) => b.deliveries - a.deliveries || a.name.localeCompare(b.name));
  }, [driverStats]);

  const monthlyAll = useMemo(() => monthlyDriverStats.map((driver) => ({
    month: driver.month_start,
    name: driver.driver_name,
    deliveries: Number(driver.delivery_records),
    invoices: Number(driver.invoices),
    delivered: Number(driver.delivered),
    failed: Number(driver.failed),
    unconfirmed: Number(driver.unconfirmed),
    boxes: Number(driver.boxes_delivered ?? 0),
    rate: Number(driver.delivered) + Number(driver.failed) ? Number(driver.delivered) / (Number(driver.delivered) + Number(driver.failed)) : null,
  })), [monthlyDriverStats]);

  const monthlyDriverRows = useMemo(() => monthlyAll.filter((driver) => !driverQuery.trim() || driver.name.toLowerCase().includes(driverQuery.trim().toLowerCase())), [monthlyAll, driverQuery]);

  const monthOptions = useMemo(() => [...new Set(monthlyAll.map((row) => row.month))].sort().reverse(), [monthlyAll]);
  // The rows for the chosen period (all time, or one month), before the name search is applied.
  const periodBase = useMemo(() => period === 'all' ? driverRows : monthlyAll.filter((row) => row.month === period).sort((a, b) => b.deliveries - a.deliveries || a.name.localeCompare(b.name)), [period, driverRows, monthlyAll]);

  const visibleDriverStats = useMemo(() => {
    const q = driverQuery.trim().toLowerCase();
    return periodBase.filter((driver) => !q || driver.name.toLowerCase().includes(q));
  }, [periodBase, driverQuery]);

  const periodLabel = period === 'all' ? 'All time' : monthLabel(period);

  const monthlyGroups = useMemo(() => {
    const groups = new Map<string, typeof monthlyDriverRows>();
    for (const driver of monthlyDriverRows) groups.set(driver.month, [...(groups.get(driver.month) ?? []), driver]);
    return [...groups.entries()];
  }, [monthlyDriverRows]);

  const importReport = async (file: File) => {
    if (!isAdmin) { notify('Only the admin can import reports', 'error'); return; }
    setUploading(true); setUploadError(''); setProgress('Reading report…');
    try {
      const parsed = await readReport(file);
      const today = dateInJohannesburgDaysAgo(0);
      const datedRows = parsed.rows.map((row) => ({ row, date: parseDeliveryDate(row['Delivery Date']) }));
      const undated = datedRows.filter((x) => !x.date).length;
      const futureRows = datedRows.filter((x) => x.date && x.date > today).length;
      if (futureRows > 0) throw new Error(`This report includes ${futureRows.toLocaleString()} future-dated rows. No rows were imported.`);
      const skippedToday = datedRows.filter((x) => x.date === today).length;
      const historicalRows = datedRows.filter((x) => x.date && x.date < today);
      if (!historicalRows.length) throw new Error('No historical rows found. Rows dated today are not imported; nothing was saved.');
      const collected: ArchiveWrite[] = [];
      for (const { row, date } of historicalRows) {
        if (!date) continue;
        const invoice = str(row['Invoice No']).toUpperCase();
        const account = normalizeAccountKey(row['Customer']);
        if (!invoice) continue;
        const details = str(row['Details']);
        const base = {
          invoice_no: invoice, account_no: account, customer_name: str(row['Customer Name']),
          customer_address: str(row['Customer Address']), document_id: str(row['Document ID']),
          delivery_date: date, driver_name: str(row['Driver Name']), vehicle: str(row['Vehicle']),
          source_report_name: file.name,
          weight: Number.parseFloat(str(row['Weight']).replace(/[^0-9.-]/g, '')) || null,
          quantity: Number.parseInt(str(row['Invoice Qty']), 10) || null, details,
        };
        collected.push(base);
      }
      const prepared = collapseArchiveLines(collected);
      if (!prepared.length) throw new Error('No invoice numbers were found in this report. Nothing was imported.');
      const payload: ArchiveUpsert[] = [];
      for (let i = 0; i < prepared.length; i += 1) {
        const { row, keySuffix } = prepared[i];
        payload.push({ ...row, event_key: await makeEventKey(row, keySuffix) });
      }
      const chunks = Array.from({ length: Math.ceil(payload.length / 400) }, (_, i) => payload.slice(i * 400, (i + 1) * 400));
      for (let i = 0; i < chunks.length; i += 1) {
        const { error } = await supabase.from('invoice_archive_events').upsert(chunks[i], { onConflict: 'event_key' });
        if (error) throw new Error(`Import stopped at batch ${i + 1}/${chunks.length}: ${error.message}`);
        setProgress(`Saving batch ${i + 1} of ${chunks.length} · ${Math.min((i + 1) * 400, payload.length).toLocaleString()} of ${payload.length.toLocaleString()} invoices`);
      }
      setProgress('');
      const throughYesterday = dateInJohannesburgDaysAgo(1);
      notify(`Invoice history refreshed with ${payload.length.toLocaleString()} invoice events`, 'success', `Data through ${throughYesterday}${skippedToday ? ` · skipped ${skippedToday.toLocaleString()} rows dated today` : ''}${undated ? ` · skipped ${undated.toLocaleString()} rows without delivery dates` : ''}`);
      setRefreshToken((value) => value + 1);
      onArchiveChanged?.();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not import this report.';
      setUploadError(message); notify('Invoice history was not fully refreshed', 'error', message);
    } finally { setUploading(false); setProgress(''); if (inputRef.current) inputRef.current.value = ''; }
  };

  return <div className="flex w-full flex-col gap-5">
    <section className="rounded-2xl border border-line bg-surface p-5 shadow-sm md:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><p className="text-xs font-semibold tracking-wide text-accent">INVOICE DATABASE</p><h2 className="mt-1 text-2xl font-semibold">Invoice history</h2><p className="mt-2 max-w-2xl text-sm text-ink-2">Search invoice events across archived reports. Upload a separate, clean report of any length; rows dated today are skipped. Daily review uploads do not update this archive.</p></div>
        {isAdmin ? <button onClick={() => inputRef.current?.click()} disabled={uploading} className="btn-primary min-h-11"><FileUp className="h-4 w-4"/>{uploading ? 'Importing…' : 'Import report through yesterday'}</button> : <p className="max-w-[14rem] text-xs text-ink-3">Only the admin can import reports.</p>}
        <input ref={inputRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={(e: ChangeEvent<HTMLInputElement>) => { const file = e.target.files?.[0]; if (file) void importReport(file); }}/>
      </div>
      {(progress || uploadError) && <div className={`mt-4 flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${uploadError ? 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300' : 'bg-accent-soft text-accent-ink'}`}>{uploadError ? <AlertCircle className="h-4 w-4 shrink-0"/> : <Loader2 className="h-4 w-4 animate-spin"/>}{progress || uploadError}</div>}
    </section>
    <div role="tablist" aria-label="Invoice database views" className="flex w-fit gap-1 rounded-xl border border-line bg-surface p-1">
      <button type="button" role="tab" aria-selected={activeTab === 'invoices'} onClick={() => setActiveTab('invoices')} className={`flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium ${activeTab === 'invoices' ? 'bg-accent-soft text-accent-ink' : 'text-ink-2 hover:bg-surface-2'}`}><Search className="h-4 w-4"/>Invoices</button>
      <button type="button" role="tab" aria-selected={activeTab === 'drivers'} onClick={() => setActiveTab('drivers')} className={`flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium ${activeTab === 'drivers' ? 'bg-accent-soft text-accent-ink' : 'text-ink-2 hover:bg-surface-2'}`}><BarChart3 className="h-4 w-4"/>Driver analytics</button>
    </div>
    {activeTab === 'invoices' ? <>
    <label className="relative block"><Search className="absolute left-3 top-3 h-4 w-4 text-ink-3"/><input className="field pl-10" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search invoice number, account, or customer"/></label>
    {loadError && <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">{loadError}</div>}
    <div className="flex items-center gap-2 text-sm text-ink-2">{loading ? <Loader2 className="h-4 w-4 animate-spin"/> : <Database className="h-4 w-4"/>}{grouped.length.toLocaleString()} invoice{grouped.length === 1 ? '' : 's'} shown{events.length === 200 ? ' · showing the latest 200 matches' : ''}</div>
    <div className="grid gap-2">{grouped.map((group) => {
      const first = group[0];
      const latest = group[0];
      const delivered = group.filter((event) => event.outcome === 'delivered').length;
      const failed = group.filter((event) => event.outcome === 'failed').length;
      const other = group.filter((event) => event.outcome === 'other').length;
      return <button
        key={`${first.account_no}-${first.invoice_no}`}
        type="button"
        onClick={() => setSelectedInvoice(group)}
        aria-label={`View ${group.length} delivery records for invoice ${first.invoice_no}`}
        className="group flex w-full flex-wrap items-center gap-x-5 gap-y-3 rounded-xl border border-line bg-surface px-4 py-3 text-left shadow-sm transition hover:border-accent/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:px-5"
      >
        <div className="min-w-[180px] flex-1">
          <h3 className="font-mono text-base font-semibold">{first.invoice_no}</h3>
          <p className="mt-0.5 truncate text-sm font-medium text-ink-2">{first.customer_name || 'Customer name unavailable'} <span className="font-mono text-ink-3">· {first.account_no}</span></p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-md bg-surface-2 px-2 py-1 text-ink-2">{group.length} {group.length === 1 ? 'delivery record' : 'delivery records'}</span>
          {delivered > 0 && <span className="rounded-md bg-emerald-50 px-2 py-1 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200"><CheckCircle2 className="mr-1 inline h-3.5 w-3.5"/>{delivered} delivered</span>}
          {failed > 0 && <span className="rounded-md bg-red-50 px-2 py-1 text-red-800 dark:bg-red-500/15 dark:text-red-200"><XCircle className="mr-1 inline h-3.5 w-3.5"/>{failed} failed</span>}
          {other > 0 && <span className="rounded-md bg-amber-50 px-2 py-1 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">{other} unconfirmed</span>}
        </div>
        <div className="flex items-center gap-2 text-xs text-ink-3"><span>Latest: {latest.delivery_date} · {latest.outcome === 'delivered' ? 'Delivered' : latest.outcome === 'failed' ? 'Failed' : 'Unconfirmed'}</span><ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5"/></div>
      </button>;
    })}</div>
    {detailDriver && monthOptions.length > 0 && <DriverDetailModal driver={detailDriver} months={monthOptions} initialMonth={period !== 'all' ? period : monthOptions[0]} onClose={() => setDetailDriver(null)} />}
    {selectedInvoice && (() => {
      const first = selectedInvoice[0];
      const delivered = selectedInvoice.filter((event) => event.outcome === 'delivered').length;
      const failed = selectedInvoice.filter((event) => event.outcome === 'failed').length;
      const other = selectedInvoice.filter((event) => event.outcome === 'other').length;
      return <Modal
        title={`Invoice ${first.invoice_no}`}
        subtitle={`${first.customer_name || 'Customer name unavailable'} · Account ${first.account_no}`}
        onClose={() => setSelectedInvoice(null)}
        width="lg"
      >
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-md bg-surface-2 px-2.5 py-1.5 text-ink-2">{selectedInvoice.length} {selectedInvoice.length === 1 ? 'delivery record' : 'delivery records'}</span>
            {delivered > 0 && <span className="rounded-md bg-emerald-50 px-2.5 py-1.5 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200">{delivered} delivered</span>}
            {failed > 0 && <span className="rounded-md bg-red-50 px-2.5 py-1.5 text-red-800 dark:bg-red-500/15 dark:text-red-200">{failed} failed</span>}
            {other > 0 && <span className="rounded-md bg-amber-50 px-2.5 py-1.5 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">{other} unconfirmed</span>}
          </div>
          <ol className="space-y-3">
            {selectedInvoice.map((event) => <li key={event.event_key} className="rounded-xl border border-line bg-surface-2/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b className="text-sm">{event.delivery_date}</b>
                <span className={`rounded-md px-2 py-1 text-xs font-medium ${event.outcome === 'delivered' ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200' : event.outcome === 'failed' ? 'bg-red-50 text-red-800 dark:bg-red-500/15 dark:text-red-200' : 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200'}`}>
                  {event.outcome === 'delivered' ? 'Delivered' : event.outcome === 'failed' ? 'Delivery failed' : 'Unconfirmed'}
                </span>
              </div>
              <p className="mt-2 text-sm text-ink-2">{event.driver_name || 'Driver unavailable'}{event.vehicle ? ` · ${event.vehicle}` : ''}{event.document_id ? ` · Document ${event.document_id}` : ''}</p>
              {(event.quantity != null || event.weight != null) && <p className="mt-1 text-xs text-ink-3">{event.quantity != null ? `Quantity ${event.quantity}` : ''}{event.quantity != null && event.weight != null ? ' · ' : ''}{event.weight != null ? `Weight ${event.weight}` : ''}</p>}
              {event.details && <p className="mt-2 text-xs text-ink-3">Report note: {event.details}</p>}
              {event.source_report_name && <p className="mt-2 truncate text-xs text-ink-3" title={event.source_report_name}>Source: {event.source_report_name}</p>}
            </li>)}
          </ol>
        </div>
      </Modal>;
    })()}
    {!loading && !loadError && !grouped.length && <div className="rounded-xl border border-dashed border-line-strong bg-surface p-10 text-center text-sm text-ink-3"><Clock3 className="mx-auto mb-3 h-6 w-6"/>{query ? 'No matching invoices found in archived history.' : 'No invoice history yet. Import a separate report; any date range is accepted, and today’s rows are skipped.'}</div>}
    </> : <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line p-5 md:p-6">
        <div><h3 className="text-lg font-semibold">Driver analytics</h3><p className="mt-1 text-sm text-ink-2">{period === 'all' ? 'Totals across all archived delivery records, grouped by driver.' : `Delivery records for ${periodLabel}, grouped by driver.`} Click a driver for the day-by-day detail.</p></div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-nowrap">
          <label className="relative block min-w-[180px] flex-1 sm:max-w-xs"><Search className="absolute left-3 top-3 h-4 w-4 text-ink-3"/><input className="field pl-10" value={driverQuery} onChange={(event) => setDriverQuery(event.target.value)} placeholder="Find a driver" aria-label="Find a driver"/></label>
          <select value={period} onChange={(event) => setPeriod(event.target.value)} className="h-10 rounded-lg border border-line bg-surface px-3 text-sm" aria-label="Period">
            <option value="all">All time</option>
            {monthOptions.map((month) => <option key={month} value={month}>{monthLabel(month)}</option>)}
          </select>
          <button type="button" onClick={() => exportDriverTable(visibleDriverStats, periodLabel, `driver-analytics-${period === 'all' ? 'all-time' : period.slice(0, 7)}.xlsx`)} disabled={!visibleDriverStats.length} className="btn-secondary h-10"><Download className="h-4 w-4"/>Export</button>
          <button type="button" onClick={() => setDriverRefreshToken((token) => token + 1)} disabled={driverLoading} className="btn-secondary h-10">{driverLoading ? <Loader2 className="h-4 w-4 animate-spin"/> : <Database className="h-4 w-4"/>}Refresh</button>
        </div>
      </div>
      {driverLoadError && <div role="alert" className="m-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">{driverLoadError}</div>}
      {driverLoading ? <div className="flex items-center gap-2 p-8 text-sm text-ink-2"><Loader2 className="h-4 w-4 animate-spin"/>Loading driver summary…</div> : !driverLoadError && !driverStats.length ? <div className="p-10 text-center text-sm text-ink-3"><Database className="mx-auto mb-3 h-6 w-6"/>Import invoice history to see driver analytics.</div> : !driverLoadError && <>
        {(() => {
          const totals = periodBase.reduce((sum, driver) => ({
            deliveries: sum.deliveries + driver.deliveries,
            invoices: sum.invoices + driver.invoices,
            delivered: sum.delivered + driver.delivered,
            failed: sum.failed + driver.failed,
            unconfirmed: sum.unconfirmed + driver.unconfirmed,
            boxes: sum.boxes + driver.boxes,
          }), { deliveries: 0, invoices: 0, delivered: 0, failed: 0, unconfirmed: 0, boxes: 0 });
          const confirmed = totals.delivered + totals.failed;
          const rate = confirmed ? Math.round((totals.delivered / confirmed) * 100) : null;
          return <div className="grid grid-cols-2 gap-3 p-5 md:grid-cols-5 md:p-6">
            <div className="rounded-xl bg-surface-2 p-4"><p className="text-xs text-ink-3">Delivery records</p><p className="mt-1 text-2xl font-semibold">{totals.deliveries.toLocaleString()}</p></div>
            <div className="rounded-xl bg-surface-2 p-4"><p className="text-xs text-ink-3">Drivers</p><p className="mt-1 text-2xl font-semibold">{periodBase.length.toLocaleString()}</p></div>
            <div className="rounded-xl bg-surface-2 p-4"><p className="text-xs text-ink-3">Delivered</p><p className="mt-1 text-2xl font-semibold text-emerald-700 dark:text-emerald-300">{totals.delivered.toLocaleString()}</p></div>
            <div className="rounded-xl bg-surface-2 p-4"><p className="text-xs text-ink-3">Boxes delivered</p><p className="mt-1 text-2xl font-semibold">{totals.boxes.toLocaleString()}</p></div>
            <div className="rounded-xl bg-surface-2 p-4"><p className="text-xs text-ink-3">Confirmed delivery rate</p><p className="mt-1 text-2xl font-semibold">{rate == null ? '—' : `${rate}%`}</p><p className="mt-1 text-xs text-ink-3">{totals.failed.toLocaleString()} failed · {totals.unconfirmed.toLocaleString()} unconfirmed</p></div>
          </div>;
        })()}
        <div className="border-t border-line px-5 py-3 text-xs text-ink-3">Rate is Delivered ÷ (Delivered + Failed); unconfirmed records are excluded. Boxes are the Invoice Qty on delivered records. Counts are report events and may include multiple deliveries for one invoice.</div>
        <section className="border-t border-line p-5 md:p-6">
          <div className="mb-4"><h4 className="font-semibold">Monthly best drivers</h4><p className="mt-1 text-xs text-ink-3">Driver of the month (gold star) is the most delivered invoices; the blue star is the most boxes delivered. Stars go to finished months only; the month in progress is not awarded until it ends. Ties are shown together.</p></div>
          {!monthlyGroups.length ? <p className="text-sm text-ink-3">No monthly delivery records available.</p> : <div className="grid gap-3 md:grid-cols-2">
            {monthlyGroups.map(([month, drivers]) => {
              const highestDelivered = Math.max(...drivers.map((driver) => driver.delivered));
              const completed = isCompletedMonth(month);
              const leaders = completed ? drivers.filter((driver) => driver.delivered === highestDelivered && highestDelivered > 0) : [];
              const highestBoxes = Math.max(0, ...drivers.map((driver) => driver.boxes));
              const boxLeaders = completed && highestBoxes > 0 ? drivers.filter((driver) => driver.boxes === highestBoxes) : [];
              const label = new Date(`${month}T00:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
              return <article key={month} className="rounded-xl border border-line bg-surface-2/50 p-4">
                <h5 className="flex items-center gap-2 text-sm font-semibold">{label}{!completed && <span className="rounded-md bg-surface-3 px-1.5 py-0.5 text-[11px] font-medium text-ink-2">In progress</span>}</h5>
                {leaders.length ? <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <DriverStar size={36} />
                  <div className="min-w-0 flex-1"><p className="text-xs text-ink-3">{leaders.length > 1 ? 'Drivers of the month' : 'Driver of the month'} · most delivered invoices</p><p className="mt-0.5 font-medium">{leaders.map((driver) => driver.name).join(', ')}</p></div>
                  <div className="text-right"><p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">{highestDelivered.toLocaleString()} delivered invoices</p>{leaders.length === 1 && <p className="text-xs text-ink-3">{leaders[0].rate == null ? 'No confirmed rate' : `${Math.round(leaders[0].rate * 100)}% confirmed rate`}</p>}</div>
                </div> : <p className="mt-3 text-sm text-ink-3">{completed ? 'No confirmed deliveries this month.' : 'The best driver is confirmed when this month ends.'}</p>}
                {boxLeaders.length > 0 && <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <DriverStar size={36} variant="blue" />
                  <div className="min-w-0 flex-1"><p className="text-xs text-ink-3">{boxLeaders.length > 1 ? 'Most boxes delivered (tie)' : 'Most boxes delivered'}</p><p className="mt-0.5 font-medium">{boxLeaders.map((driver) => driver.name).join(', ')}</p></div>
                  <div className="text-right"><p className="text-sm font-semibold text-sky-700 dark:text-sky-300">{highestBoxes.toLocaleString()} boxes</p></div>
                </div>}
                <details className="mt-3 border-t border-line pt-2">
                  <summary className="cursor-pointer text-xs font-medium text-ink-2">Show all {drivers.length} drivers this month</summary>
                  <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[460px] text-xs"><thead><tr className="text-left text-ink-3"><th className="py-2 font-medium">Driver</th><th className="px-2 py-2 text-right font-medium">Delivered</th><th className="px-2 py-2 text-right font-medium">Boxes</th><th className="px-2 py-2 text-right font-medium">Failed</th><th className="py-2 text-right font-medium">Rate</th></tr></thead><tbody>{drivers.map((driver) => <tr key={driver.name} className="border-t border-line"><th className="py-2 text-left font-medium">{driver.name}{completed && driver.delivered === highestDelivered && highestDelivered > 0 ? <span className="ml-1 text-amber-500" aria-label="Driver of the month, most delivered invoices">★</span> : null}{completed && highestBoxes > 0 && driver.boxes === highestBoxes ? <span className="ml-1 text-sky-500" aria-label="Most boxes delivered">★</span> : null}</th><td className="px-2 py-2 text-right tabular-nums">{driver.delivered.toLocaleString()}</td><td className="px-2 py-2 text-right tabular-nums">{driver.boxes.toLocaleString()}</td><td className="px-2 py-2 text-right tabular-nums">{driver.failed.toLocaleString()}</td><td className="py-2 text-right tabular-nums">{driver.rate == null ? '—' : `${Math.round(driver.rate * 100)}%`}</td></tr>)}</tbody></table></div>
                </details>
              </article>;
            })}
          </div>}
        </section>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-sm">
            <thead className="bg-surface-2 text-left text-xs text-ink-3"><tr>
              <th className="px-5 py-3 font-medium">Driver</th><th className="px-4 py-3 text-right font-medium">Records</th><th className="px-4 py-3 text-right font-medium">Invoices</th><th className="px-4 py-3 text-right font-medium">Delivered</th><th className="px-4 py-3 text-right font-medium">Boxes</th><th className="px-4 py-3 text-right font-medium">Failed</th><th className="px-4 py-3 text-right font-medium">Unconfirmed</th><th className="px-5 py-3 text-right font-medium">Confirmed rate</th>
            </tr></thead>
            <tbody>{visibleDriverStats.map((driver) => <tr key={driver.name} className="border-t border-line hover:bg-surface-2/50">
              <th scope="row" className="px-5 py-3 text-left font-medium">{driver.name === 'Driver unavailable' ? driver.name : <button type="button" onClick={() => setDetailDriver(driver.name)} className="text-left font-medium underline-offset-2 hover:underline">{driver.name}</button>}</th><td className="px-4 py-3 text-right tabular-nums">{driver.deliveries.toLocaleString()}</td><td className="px-4 py-3 text-right tabular-nums">{driver.invoices.toLocaleString()}</td><td className="px-4 py-3 text-right tabular-nums text-emerald-700 dark:text-emerald-300">{driver.delivered.toLocaleString()}</td><td className="px-4 py-3 text-right tabular-nums">{driver.boxes.toLocaleString()}</td><td className="px-4 py-3 text-right tabular-nums text-red-700 dark:text-red-300">{driver.failed.toLocaleString()}</td><td className="px-4 py-3 text-right tabular-nums">{driver.unconfirmed.toLocaleString()}</td><td className="px-5 py-3 text-right font-medium tabular-nums">{driver.rate == null ? '—' : `${Math.round(driver.rate * 100)}%`}</td>
            </tr>)}</tbody>
          </table>
          {!visibleDriverStats.length && <p className="p-8 text-center text-sm text-ink-3">No drivers match “{driverQuery}”.</p>}
        </div>
      </>}
    </section>}
  </div>;
}

