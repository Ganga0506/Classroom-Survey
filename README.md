# Classroom Survey

Instructors create multiple-choice and true/false surveys, activate one at a time and project a QR code. Students scan the code and submit from a browser without an account. Instructors can refresh charts, export a CSV and revisit closed or archived surveys. [Open the live app](https://classroom-survey.ganga-mahesh00.workers.dev/)

## Run locally

1. Install Node.js 24 LTS and npm. Clone this repository and open a terminal at its root.
2. Create a dedicated Supabase project. In Authentication, disable public sign-ups and anonymous Auth sign-ins. Enable email/password login and create a confirmed instructor user through the dashboard. Every authenticated account has instructor privileges.
3. In the Supabase SQL Editor, run each entire migration once, in the order below. For an existing project, start at the first unapplied migration. [Detailed setup instructions](supabase/SETUP.md)

   | Order | Migration | Provides |
   | --- | --- | --- |
   | 1 | [Schema](supabase/migrations/20261217000100_schema.sql) | Tables, constraints, access grants, RLS, history protection |
   | 2 | [Public and lifecycle RPCs](supabase/migrations/20261217000200_rpcs.sql) | Activation, closure, public lookup and atomic student submission |
   | 3 | [Dashboard](supabase/migrations/20261217000300_dashboard.sql) | Duplicate, archive and confirmed deletion |
   | 4 | [Editor](supabase/migrations/20261217000400_editor.sql) | Atomic saves and stale-edit detection |
   | 5 | [Results](supabase/migrations/20261217000500_results.sql) | Instructor-only aggregates and complete CSV export data |

4. Install dependencies and create the local settings file on first setup.

   ```sh
   npm ci
   cp .env.example .env.local
   ```

5. Set `VITE_SUPABASE_URL` to the project URL and `VITE_SUPABASE_PUBLISHABLE_KEY` to its publishable key (legacy anon is also supported). Optionally set `VITE_PUBLIC_APP_URL` to the public base URL for student links. Leaving it empty uses the presenter's current origin. All `VITE_` values are browser-visible. Keep privileged credentials out of these settings. Git ignores `.env.local`.
6. Run `npm run dev` and open the URL Vite prints. For a same-Wi-Fi phone test, run `npm run dev -- --host 0.0.0.0` and open the printed **Network** URL on the instructor computer before presenting.

## Deploy with Cloudflare

The owner connected this repository to Cloudflare for production builds. To reproduce a Pages deployment, open **Workers & Pages**, create a Pages project with Git integration, select this GitHub repository, and use the following build settings. [Cloudflare Pages Git integration](https://developers.cloudflare.com/pages/get-started/git-integration/)

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Root directory | Repository root |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Build-time variables | The public Supabase URL and publishable key from local setup, plus the optional public app URL |

Save and deploy. Changes to Vite configuration values require a rebuild. Direct navigation to `/login`, `/dashboard` and `/s/:slug` must serve the SPA entry point. Pages supports SPA fallback for a project without a top-level `404.html`. For a Workers static-assets deployment on a `workers.dev` host, configure the assets directory as `./dist` and `assets.not_found_handling` as `single-page-application`. [Pages routing](https://developers.cloudflare.com/pages/configuration/serving-pages/) · [Workers SPA routing](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/)

## Test

- Run `npm run lint`, `npm run format:check` and `npm run build`. Use `npm run preview` to inspect the production bundle.
- After applying the migrations, run each complete SQL test in a separate SQL Editor query. Each uses temporary survey data, rolls back and returns a PASS row. Run outside a live class because lifecycle tests briefly acquire locks. [Database permissions and lifecycle](supabase/tests/database_phase.sql) · [Editor transactions](supabase/tests/editor_phase.sql) · [Results, CSV data and duplication](supabase/tests/results_phase.sql)
- Sign in, create a practice survey and activate it outside a live session. Present its QR, scan from a phone, answer every question and submit. Reload in the same browser and check the already-submitted message. Confirm one response in Results, export CSV, close the survey and reopen the student link.
- In a signed-out browser, open a protected results link and check the redirect to login. Test Tab, Shift+Tab and Enter on instructor controls, Escape in confirmation dialogs and arrow keys in student radio groups.
- Use Archive to retain history. Deleting a survey removes its responses. Submitting uses a transaction and a unique browser token per survey; clearing site storage or switching browsers changes the browser identity.

The [decisions](DECISIONS.md), [verification checklist](TODO.md) and [development log](AI_LOG.md) record the agreed behavior, evidence and remaining work.
