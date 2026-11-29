# FMIC Workforce

FMIC Workforce is a Next.js and MySQL application for employee records, custody and expenses, overtime, and leave. Sign-in uses the existing employee code shown as **Employee ID**. Authentication accounts are linked to employee records and managed from **Accounts**.

## Access

| Role | Read access | Actions |
| --- | --- | --- |
| ADMIN, CEO | All modules and accounts | Full module and account management |
| ACCOUNTING | All workforce modules | Add invoices to existing custody deposits |
| SUPERVISOR | Own records and explicitly assigned employees | Submit overtime for active assigned employees |
| TECHNICIAN | Own records | Submit personal leave requests |

Supervisor assignments are managed in **Accounts**. Other employees’ identity and compensation fields are omitted from the supervisor’s employee directory, and their overtime pay is omitted. On password reset, an administrator assigns a temporary password and shares it privately with the verified employee. The employee must replace it at the next sign-in. The **My account** page supports ordinary password changes. Password changes, administrative account edits, and employee deactivation invalidate existing sessions.

## Production rollout

Railway deploys from GitHub. Apply the following steps on a trusted operator machine or in an authenticated Railway environment before advancing the production branch.

1. Confirm that you have a current database backup. Use Railway’s secret management to supply the existing MySQL `DATABASE_URL`. Set `APP_ORIGIN` to the exact public HTTPS origin, without a trailing slash, if it differs from the origin received by Next.js. If you configure `AUTH_CLIENT_IP_HEADER`, use only a header the trusted proxy overwrites and cannot be supplied by clients. Without it, the app applies a shared request limit alongside employee-level throttling.
2. Install dependencies with `npm ci` and run `npm run access -- migrate` against the existing database. This repeatable migration adds access tables and expands the existing custody receipt and status fields. It stops on unexpected legacy column definitions. It preserves employee credentials and business records. Legacy passwords and role fields confer no access in the new system.
3. Choose an active employee to receive the initial ADMIN account. From Bash, run the following and enter a unique temporary password from a password manager. The command sends the password through standard input.

   ```bash
   read -r -s -p 'Temporary administrator password: ' fmic_admin_password
   printf '\n'
   printf '%s\n' "$fmic_admin_password" | npm run access -- bootstrap '<existing employee ID>'
   unset fmic_admin_password
   ```

   Bootstrap can create only the first account. The password must contain at least 14 characters and fit within 72 UTF-8 bytes.
4. Deploy the validated revision. Sign in over HTTPS as the initial administrator, replace the temporary password, and sign in again. Provision the remaining accounts and supervisors’ assignments from **Accounts**.
5. Schedule `npm run access -- prune` regularly to clear expired session and rate-limit rows. Sessions expire after eight hours even when pruning has not run.

If the only administrator is locked out, an authorized database operator can verify the employee’s identity and run the same password-input command with `recover-admin` in place of `bootstrap`. This resets an existing, enabled ADMIN or CEO account and revokes its sessions.

The access migration uses MySQL DDL, which commits each operation independently. If a migration is interrupted, correct the reported issue and rerun it. Keep the added tables and expanded columns during an application rollback so the new access records and business states remain available.

## Development and validation

Use Node.js 22 or newer and the same MySQL version as production. For a new disposable database, point `DATABASE_URL` to it and use `npx prisma db init` to create the base application tables, then `npm run access -- migrate`. Start the development server with `npm run dev`.

Run `npm run build` for a production build. The HTTP integration suite requires an empty local MySQL database named `fmic_test` with the base tables and a local server configured to use it. Set `TEST_ORIGIN` to that server’s origin and match `APP_ORIGIN` if set. Run `npm run test:access`. The suite creates temporary employees and passwords, migrates and bootstraps the test database, tests permissions and isolation through the API, and removes its test records.


## Performance reviews

From **Performance reviews**, supervisors can submit a three-day or weekly rating and feedback for active employees assigned to them. The period is inclusive and ends on the selected date in Riyadh time. Each supervisor can submit one review per employee, cadence, and end date. The optional site field identifies the project or work location.

ADMIN and CEO can read all reviews. Supervisors can read reviews they wrote for current assignments and any feedback about themselves. Employees in other roles can read only reviews about themselves. Reviews remain available to leadership and the employee after reassignment. Only supervisors can submit reviews.

For the first deployment of this module, run `npm run access -- migrate-reviews` with the production database connection before deploying the application revision. This repeatable migration creates the review table. It uses the existing Employee and supervisor assignment tables.


## Employee codes

Before deploying automatic employee codes, run `npm run access -- migrate-employee-codes` against the production database. The migration seeds the sequence from the highest existing numeric FMIC code and can be rerun safely. New employees receive the next code on save. Existing codes stay valid for sign-in, and deleting an employee does not reuse their code.

## Attendance and site management

Attendance uses the existing FMIC session and employee IDs. Run `npm run access -- migrate-attendance` before releasing this branch. The migration creates only attendance tables and a retention marker. It is repeatable and leaves the existing modules and records in place.

- ADMIN and CEO manage work locations, assignments and schedules, inspect GPS verification and audit history, decide corrections, and export XLSX reports. Accounting can read company attendance and export summaries without access to employee GPS coordinates. Supervisor team visibility follows the existing Accounts assignments. All roles can punch for themselves at authorized locations.
- The clock asks for one fresh GPS reading per punch. Browser geolocation is a verification signal and can be spoofed. Inaccurate, stale, out-of-range and borderline submissions can be reviewed by leadership. Open **Attendance corrections** for legitimate exceptions. Attachment downloads are permission-scoped.
- Work days and schedules use Asia/Riyadh. The scheduled end is the absence deadline. Rows with approved leave or scheduled rest days are excluded from the attendance denominator. Overnight visits are grouped by the shift’s opening date. Multiple visits are combined without overlap and the first visit’s scheduled break is deducted once per work day. Open sessions accrue report hours only up to scheduled end until completed. Suggested overtime is informational and uses completed GPS-verified visits. Payroll and overtime approvals are separate workflows.
- Schedule or roster changes apply to the Riyadh date of the change. Past assignments and schedule revisions are retained, and visits keep their original scheduled times. Correction approvals keep original clock events and log before/after time changes.
- The report range supports up to 31 days. Daily, rolling weekly and month-to-date presets are available. Excel exports contain attendance, correction, summary and trend worksheets. The attendance map uses OpenStreetMap. Employee event points are historical, displayed only to leadership, and use stored punch locations rather than continuous tracking.
- Configure `ATTENDANCE_DEFAULT_RADIUS` (default 150 m, range 10–5000), `ATTENDANCE_MAX_ACCURACY` (75 m, range 5–1000), `ATTENDANCE_GPS_FRESH_SECONDS` (60 s, range 10–180), `ATTENDANCE_MISSING_CHECKOUT_DELAY` (120 min, range 0–720) and `ATTENDANCE_GPS_RETENTION_DAYS` (30 days, range 1–365). The first clock access after the daily retention interval starts deletion of expired precise GPS fields. Schedule `npm run access -- prune-attendance` in the production environment if retention must run while the app is idle. A retention job clears precise GPS fields without deleting attendance times, verification outcomes or audit history.
- For the custom domain, keep `APP_ORIGIN=https://fmic-people.com` on Railway if that value is required by the existing proxy configuration. Production requests use HTTPS for browser geolocation.

The MySQL integration suite runs via `npm run test:access` against the disposable local database described above. To check mobile GPS and language behavior, start a local production build, then set `TEST_ORIGIN` to the app’s origin and run `npm run test:attendance-browser`. Set `CHROMIUM_BIN` if Chromium is installed at a different path. Browser tests simulate coordinates and permission denial. The MySQL suite exercises actual server-side GPS, locking and access checks.


### Location picker

Work locations can be selected using browser GPS, a pasted Google Maps share link or decimal coordinates, a submitted address search, or the draggable pin. Google share links are used to extract the selected pin. Camera-center-only links are declined because they can point to a different location. The picker requires no Google Cloud project or API key.

Address search defaults to Nominatim. Search is submitted explicitly, uses a site-level Saudi Arabia bias and Arabic or English language preference, caches results in memory for 24 hours, and limits upstream traffic to less than one request per second across replicas. It is intended for occasional administrator searches. Set the Railway server variable `ATTENDANCE_GEOCODING_URL` to an HTTPS Nominatim-compatible search endpoint if traffic or provider needs change. An endpoint that redirects is rejected. The browser tile provider can be changed at build time via `NEXT_PUBLIC_ATTENDANCE_TILE_URL` (an HTTPS raster template containing `{z}`, `{x}`, and `{y}`) and `NEXT_PUBLIC_ATTENDANCE_TILE_CREDIT` (the provider’s attribution text). Select providers whose terms fit your usage.

Location search sends the entered public address to the configured geocoder. Browser GPS selection and imported pin coordinates populate the unsaved work-location form. Attendance punch rules are unchanged.
