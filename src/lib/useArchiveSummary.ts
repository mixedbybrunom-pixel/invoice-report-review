import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { isArchiveStale, latestMonthAward, type MonthAward, type MonthlyDriverRow } from '@/lib/driverAwards';

/** Loads the newest archived delivery date and the latest driver-of-the-month award. */
export function useArchiveSummary(enabled: boolean) {
  const [lastDate, setLastDate] = useState<string | null>(null);
  const [award, setAward] = useState<MonthAward | null>(null);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [latest, monthly] = await Promise.all([
        supabase.from('invoice_archive_events').select('delivery_date').order('delivery_date', { ascending: false }).limit(1),
        supabase.rpc('invoice_archive_monthly_driver_stats'),
      ]);
      if (latest.error || monthly.error) throw latest.error ?? monthly.error;
      setLastDate((latest.data?.[0]?.delivery_date as string | undefined) ?? null);
      setAward(latestMonthAward((monthly.data ?? []) as MonthlyDriverRow[]));
      setLoaded(true);
    } catch {
      // The star and the reminder are extras. If they cannot load, the rest of the app still works.
      setLoaded(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) { setLastDate(null); setAward(null); setLoaded(false); return; }
    void refresh();
  }, [enabled, refresh]);

  return { lastDate, award, loaded, stale: loaded && isArchiveStale(lastDate), refresh };
}
