-- Adds boxes delivered (sum of Invoice Qty on delivered records) to the driver analytics functions.
drop function if exists public.invoice_archive_driver_stats();
drop function if exists public.invoice_archive_monthly_driver_stats();

create function public.invoice_archive_driver_stats()
returns table (
  driver_name text,
  delivery_records bigint,
  invoices bigint,
  delivered bigint,
  failed bigint,
  unconfirmed bigint,
  boxes_delivered bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    coalesce(nullif(btrim(e.driver_name), ''), 'Driver unavailable') as driver_name,
    count(*)::bigint as delivery_records,
    count(distinct (e.account_no, e.invoice_no))::bigint as invoices,
    count(*) filter (where e.outcome = 'delivered')::bigint as delivered,
    count(*) filter (where e.outcome = 'failed')::bigint as failed,
    count(*) filter (where e.outcome = 'other')::bigint as unconfirmed,
    coalesce(sum(e.quantity) filter (where e.outcome = 'delivered'), 0)::bigint as boxes_delivered
  from public.invoice_archive_events as e
  group by 1
  order by count(*) desc, 1;
$$;

revoke all on function public.invoice_archive_driver_stats() from public, anon;
grant execute on function public.invoice_archive_driver_stats() to authenticated;

create function public.invoice_archive_monthly_driver_stats()
returns table (
  month_start date,
  driver_name text,
  delivery_records bigint,
  invoices bigint,
  delivered bigint,
  failed bigint,
  unconfirmed bigint,
  boxes_delivered bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    date_trunc('month', e.delivery_date)::date as month_start,
    coalesce(nullif(btrim(e.driver_name), ''), 'Driver unavailable') as driver_name,
    count(*)::bigint as delivery_records,
    count(distinct (e.account_no, e.invoice_no))::bigint as invoices,
    count(*) filter (where e.outcome = 'delivered')::bigint as delivered,
    count(*) filter (where e.outcome = 'failed')::bigint as failed,
    count(*) filter (where e.outcome = 'other')::bigint as unconfirmed,
    coalesce(sum(e.quantity) filter (where e.outcome = 'delivered'), 0)::bigint as boxes_delivered
  from public.invoice_archive_events as e
  group by 1, 2
  order by 1 desc, count(*) filter (where e.outcome = 'delivered') desc, 2;
$$;

revoke all on function public.invoice_archive_monthly_driver_stats() from public, anon;
grant execute on function public.invoice_archive_monthly_driver_stats() to authenticated;
