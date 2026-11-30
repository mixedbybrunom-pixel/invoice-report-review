-- Only the admin may add or change invoice archive data (the delivery report import).
-- Everyone in the team can still read it.

drop policy if exists "Team members can insert invoice archive" on public.invoice_archive_events;
drop policy if exists "Team members can update invoice archive" on public.invoice_archive_events;
drop policy if exists "Admins can insert invoice archive" on public.invoice_archive_events;
drop policy if exists "Admins can update invoice archive" on public.invoice_archive_events;

create policy "Admins can insert invoice archive" on public.invoice_archive_events
  for insert to authenticated with check (
    exists (select 1 from public.invoice_review_members m where m.user_id = (select auth.uid()) and m.role = 'admin')
  );

create policy "Admins can update invoice archive" on public.invoice_archive_events
  for update to authenticated using (
    exists (select 1 from public.invoice_review_members m where m.user_id = (select auth.uid()) and m.role = 'admin')
  ) with check (
    exists (select 1 from public.invoice_review_members m where m.user_id = (select auth.uid()) and m.role = 'admin')
  );
