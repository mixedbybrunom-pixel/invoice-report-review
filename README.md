# Invoice Report Review

Version 1.27.0

Hosted on Cloudflare Workers. Every commit to the main branch is built and deployed automatically.

## Run it locally

1. Copy `.env.example` to `.env` and add the Supabase project URL and publishable key.
2. Run `npm ci` from this folder.
3. Run `npm run dev` and open the local address printed in the terminal.
4. Sign in with a review-team account, upload an `.xlsx` or `.xls` report, and review the flagged invoices.

The app uses a denser default layout close to 90% browser zoom. The sign-in screen has a larger CCL logo and is titled **Sign in to CCL Report Review**. **Search accounts** in the sidebar looks up account number, customer, address, and territory in the current master file. The **Master file** button remains available to load or update the master.

Resolution reasons are grouped by issue type and draw from the stat cards: invoice number corrected or verified, zero weight confirmed, weight corrected, duplicate/conflict reviewed, territory verified or corrected, shared accounts across branches, accounts added to the master file, internal CCL accounts, repairs, redeliveries, and driver checks. **Other** requires an explanation. The same choices are available for bulk resolution. Resolving one row affects only that row, including when the report contains repeated invoice numbers.

Account search treats leading zeroes as formatting, so searching `02665` also finds the master account stored as `2665`. **Group by account** turns on every time a report is loaded; the collapsed view has separate **Account**, **Customer name**, and **Issues to fix** columns. Expand an account to see its invoice rows and invoice details. Account headings are numbered and have individual expand/collapse controls, plus **Collapse all** and **Expand all**. The checkbox switches back to the flat invoice list. Account IDs with leading zeroes group together. Table rows now show the issue selected in the filter first, with a count of any other issues on that invoice, so a Multi-driver view no longer appears to contain only Territory split records.

The **Activity** dashboard shows resolution and reopen actions for the current report, including reviewer email, reason, note, and time. The invoice detail also shows who last resolved it. Activity history is shared with the review team and retained when an invoice is reopened. Successful resolution confirmations appear at the bottom right. Dark mode uses neutral, subtle table separators and flatter row shading.

The invoice-review database is separate from the existing AurumBot project. Review decisions are shared through Supabase and protected by team membership policies.

## Invoice number rules

An invoice number is valid when it is `02xxxxxx` or `00xxxxxx` (8 digits), or `56xxxxx` (7 digits, the new series from November 2026). Five-digit numbers are repairs, invoice numbers beginning `0900` (with or without the hyphen) are Collections; rows whose Details mention `collection` are also included, and `ACC-SINV` numbers are internal CCL invoices. For account `A00135` (SUPERSTRUCT), compound references such as `(01000849& 01000849)` are accepted. Any other 8-digit number is flagged as suspicious, and everything else (for example `026937002`, `791750` or `0000005`) is flagged as an invalid invoice.

## Team access

An administrator can use **Add reviewer** inside the app. Enter the person’s email; the app displays a one-time temporary password to share privately. The new reviewer sets a personal password on first sign-in. This keeps regular user setup out of the Supabase dashboard.

The app provides email/password sign-in, a **Set or reset password** link on the sign-in screen, and an in-app password change action for signed-in reviewers. Password links return to the app’s current address, which must be included in Supabase Auth’s allowed redirect URLs. Accounts that are not in the membership table cannot read or change invoice reviews.

## Where review decisions are saved

Resolution status and notes are saved in the invoice-review Supabase project, shared by authorized team members, and scoped by the report contents and date range. Each row has its own resolution, so repeated invoice numbers can be resolved independently. Re-uploading the same report restores its decisions. The master file continues to load from the project’s existing master-data service; a master spreadsheet can also be used for the current session.

## Quick checks

Run these from the project folder:

```sh
npm run typecheck
npm run lint
npm run build
```

Then start the app and check the review flow:

1. Upload a report and resolve an invoice with a note.
2. Refresh the page, upload the same report, and confirm its resolution is still there.
3. Change a row in the report and upload the edited report; it should have a separate review state.
4. Sign in from another authorized browser profile and confirm the saved resolution is shared.


## What's new in 1.27.0

- **Master file warnings.** If the master cannot be loaded, the review screen now says territory and unknown-account checks are not running. If a later refresh fails, it says checks are using the last loaded copy, which may be out of date.
- **A failed activity-log write no longer hides a saved mark.** The mark is kept and you are told only the history line is missing.
- **Reports with no date range** are scoped to their own file, so unrelated reports cannot share marks.
- **Stricter number check.** A weight or quantity such as "12kg" or "1.2.3" is flagged as "Check weight/quantity value (not a plain number)" in Weight flags instead of being guessed.
- The master loader accepts a payload that has only `territoryMap`. Added `.env.example`.
- **Live updates** keep one connection per report instead of reconnecting every time validation reruns, so other reviewers' marks are not missed.
- Edited reports: marks follow the invoice (document id + invoice number + account) and the report's date range, so editing a row or re-exporting no longer starts a new review.

## What's new in 1.26.0

- **Review marks now survive reloads.** Marks ("territory correct", "weight confirmed" and so on) are saved against the invoice (document id + invoice number + account) and shared by every load of a report covering the same dates, instead of against a fingerprint of the whole file and the row position. Marks saved by the old method are moved across automatically the first time that exact file is opened again. Run no database change for this.
- **Driver analytics:** a month filter (the table, totals and Excel export follow it), an **Export** button, and a **driver detail** view (click a driver) with days worked, delivered invoices, boxes, failed deliveries and the failed invoices for a month.
- **Import:** lines that share an invoice, date, driver and vehicle but differ in weight or quantity are now both kept. Existing rows are not duplicated.

## What's new in 1.25.0

- **Two monthly awards:** the gold star is Driver of the month by **most delivered invoices** (now labelled as such), and a new blue star goes to the driver with the **most boxes delivered**. Both appear for finished months only, in the top banner, in each month card and next to the driver's name. Ties are shared.

## What's new in 1.24.1

- Invoice history and Driver analytics now use the full width of the page, matching the Driver of the Month banner (no side gaps).

## What's new in 1.24.0

- Invoice history import now accepts **any invoice number format** (the report is already cleaned). Only rows with no invoice number or no valid delivery date are skipped. Re-import a report to bring in rows that were previously skipped; existing rows are not duplicated.
- Driver analytics now show **boxes delivered** (sum of Invoice Qty on delivered records) per driver, per month and in the totals.
- Database: `20261202090000_driver_boxes.sql` adds `boxes_delivered` to both driver statistics functions. Run it before deploying.

## What's new in 1.23.0

- **Driver of the month star**: a shining gold star card shows the best driver (most confirmed deliveries) of the last finished month on Invoice history and on Drivers and vehicles. The month we are in is never awarded; on the 1st the finished month takes over. The monthly list marks winners with a star and labels the current month "In progress". Ties share the star.
- **Admin-only import and reminder**: only the admin can import a delivery report into Invoice history (the button is hidden for reviewers and the database now refuses their writes; run `supabase/migrations/20261127090000_invoice_archive_admin_only.sql`). When the archive has no data from the last working day, the admin sees an amber notice, a pulsing dot beside Invoice history in the sidebar and one reminder when the app opens. Reviewers just see "stats run up to <date>".
- **Subtle motion**: views and the review header fade up, the shown/need-action counts pop when they change, sidebar items nudge on hover, cards lift slightly, and the star shines. All motion switches off for people who prefer reduced motion.

## What's new in 1.22.2

- **Collections are grouped by type**: general collection invoices and collections for repairs have separate filters under a shared Collections section. Five-digit repair invoices and `YYYYMM-####` collection-for-repair invoices appear under Collections for repairs.

## What's new in 1.22.1

- **Broader Collections recognition**: supports `0900` invoice numbers with or without a hyphen and rows whose Details mention collection(s).

## What's new in 1.22.0

- **Collections filter**: invoice numbers beginning `0900-` appear in their own sidebar view. Collections rules remain intentionally lightweight while the review logic is being worked out.
- **SUPERSTRUCT invoice format**: account `A00135` accepts compound eight-digit references joined by `&`, including the parenthesized format.
- **Clearer drivers and vehicles page**: report days, review flags, and history are separated into tabs; history can be viewed by driver or day.

## What's new in 1.21.0

- **Drivers and vehicles** (left menu): shows how many drivers were out on the report day and which vehicle each used. Every report you load is saved to a shared history (table `driver_days`, added by `supabase/migrations/20261120090000_driver_days.sql`), so it builds up day by day. Loading the same day again updates it and never doubles it. Load older reports to fill in past days.
- **Review flags**: a driver who used 2 or more vehicles in a day, or a vehicle used by 2 or more drivers, waits for review with a reason. Only the admin can delete history entries.
- **History tab**: search by driver or registration, filter by dates, see which vehicles each driver used and on how many days.
- **Second colour theme**: CCL green beside the blue one (two dots in the top bar). It is saved per person and works with dark mode.
- **Clearer sidebar**: stronger text, highlighted counts, quiet zeros, collapsible groups, and Drop shipments moved to the top of its group.
- **Slightly larger small text** and normal capitals instead of ALL CAPS labels. Row height is unchanged.
- **Netlify clean-up**: the leftover Netlify code and `netlify.toml` are gone.

## What's new in 1.20.0

- **Safer master file service** (`worker/ccl-master-api.js`): keeps a dated backup (`backups/` in the R2 bucket, newest 50) before every save, checks the content it receives, refuses a save that would remove more than 20% of accounts, and compares the upload key in constant time. This file must be pasted into the `ccl-master-api` Worker in Cloudflare (Workers & Pages, ccl-master-api, Edit code). The website itself does not need it to run.
- **Full status text** in the table (the badge is wider and the full text shows on hover).
- **Clear server messages**: if the master service refuses a save, the app now shows the reason.
- **Automated tests**: run `npm test`. They cover the drop-ship rules, territory mismatch and the master service.

## What's new in 1.19.0

- **Drop shipments need a confirmation every time**: a row is a drop shipment when its account is marked as drop-ship, or when the Details or customer name say drop ship (also catches spellings like dropshp, drp ship, drop-shipment). Any territory is accepted, but the row stays in "Needs action" until someone confirms it with "Drop shipment confirmed".
- **Mark account as drop-ship (admin)**: a button in the invoice panel marks the account in the master file, so it is recognised next time. Needs the upload key.
- Unknown accounts are still checked on drop-ship rows.

## What's new in 1.18.0
- **Team updates card**: when a teammate resolves or reopens an invoice on the same report, a card stays at the bottom-left until you close it. Later fixes are added to it. Your own actions only show a small confirmation.
- **Admin-only master file controls**: only the admin sees "Manage master file", the Update master tab and the Push-to-master buttons. Reviewers can still search accounts. The upload key remains the real lock on the server.
- **Manage accounts** (admin): list, search, edit and delete master accounts, with Backup and Undo.
- **Drop shipments**: rows are treated as drop shipments when the Details or customer name mention "drop ship", or the account is ticked "Drop-ship account" in Manage accounts. They skip territory/driver checks (unknown account is still checked) and appear under "Drop shipments" in the sidebar. New resolution reason: "Drop shipment confirmed".
- **Stat cards removed**; use the left menu.
