# AI work log

## 1. Specification review

The request was to compare the database design with the four existing specifications before implementing Phase 1. I read all five files and inspected the working tree. DATABASE.md was the only new file. The route, retention, public lookup, CSV example and schema summaries needed reconciliation. The decisions and remaining implementation questions are recorded in DECISIONS.md.

## 2. Decisions

The request specified five decisions. I recorded each one with its database compatibility and documented remaining schema questions, including how closed-survey edits could destroy historical answers. This step produced documentation only.

## 3. Roadmap audit

The request was to clear unsupported checkmarks and record evidence for future checks. I compared the checklist with the documentation-only tree and the previously verified GitHub push. I cleared 122 unsupported checks and retained the push item. Phase 1 entries will be checked after verification.

## 4. Phase 1 setup

The request was to build the frontend foundation in the existing folder. I added the Vite and TypeScript configuration, Tailwind integration, a React Router home route, a basic landing page, ESLint, a formatting check and a blank Supabase environment template. Empty project directories have tracked placeholders. The instructor login control is disabled until Phase 3. I selected a project-local npm cache to keep dependency downloads in the working folder.

## 5. Verification and checklist update

The request was to verify Phase 1 before checking it off. npm installed the dependencies and `npm ls --depth=0` listed React, Vite, TypeScript, Tailwind, React Router, Supabase JS, Recharts and qrcode. I checked the directory inventory, blank template variables and Git ignore matches. I rendered Home with React's server renderer and asserted the heading and description. The built CSS contains the Tailwind border utility used on that page.

npm warned that ESLint 9 was deprecated. I upgraded ESLint and its recommended configuration to version 10, formatted the new files, and ran `npm run lint`, `npm run format:check` and `npm run build`. All passed. The build type-checked the project and emitted HTML, CSS and JavaScript in dist. npm reported install-script notices for esbuild and fsevents. The checks passed without enabling additional scripts. I checked the 11 Phase 1 items based on these results.

## 6. Commit and push

The request was to commit and push after the checks passed. The staged whitespace check passed. I committed the Phase 1 implementation and specs as f9bd78a and pushed main to origin. GitHub accepted the update from a4f00d8 to f9bd78a. The push completed on the first attempt.

## 7. Database decisions and implementation

The request resolved historical editing, token uniqueness, instructor access, activation completeness and required answers. I recorded the decisions in DECISIONS.md and added two transactional migrations for the five tables, database guards, role grants, RLS and four RPCs. Content edits and lifecycle operations coordinate on the survey row. Submissions share a row lock and use the per-survey token constraint. The public lookup returns only the closed status for a closed or archived link.

## 8. Database verification and setup instructions

The request called for SQL tests, Dashboard setup steps and a pause before checking database tasks. I wrote a rollback-only test that switches between the student and instructor database roles, checks success and failure paths, copies answered content to an editable draft and verifies whole-survey deletion. No standalone PostgreSQL CLI was available. I ran both migrations and the test using an embedded PostgreSQL runtime under ignored node_modules, with local roles representing Supabase. The test returned PASS and the follow-up count found zero surveys. The setup guide covers SQL Editor, signup restrictions, instructor provisioning and the two public browser-client settings. Hosted execution and Auth configuration await the user's results. TODO.md was left untouched.

## 9. Hosted database results

The project owner reported running both original migrations and the rollback test successfully in hosted Supabase. They also confirmed the instructor account, disabled public sign-ups and anonymous sign-ins, and local environment setup. I checked the 14 corresponding Phase 2 items in TODO.md. The broad instructor-access check remains open pending hosted workflow verification.

## 10. Instructor authentication and dashboard

The request was to implement Phases 3 and 4 with protected placeholders for creation, editing and results. I connected the public Supabase client, session provider, password login, signed-out redirect, instructor identity and local logout. The dashboard lists dated survey cards with response counts, status filters, search, loading and empty states, error feedback and action confirmations.

The existing privileges required a new migration for instructor dashboard operations. It copies a survey and its content in one transaction, archives a survey, and checks the latest response count before deleting. A changed count requires fresh confirmation. I updated the rollback test and setup guide. The owner can run just the third migration and updated test. No hosted survey data or instructor credentials were used in development.

## 11. Verification

I ran all three migrations and the updated test in embedded PostgreSQL. Duplication, archiving, restricted execution and guarded deletion passed, and the rollback left zero survey fixtures. A local Chrome smoke test intercepted Supabase calls and used a synthetic account. It exercised signed-out redirection, login, instructor identity, list rendering, title search, status filtering, the response-loss warning, cancellation, duplication navigation and logout. The first browser run identified an ambiguous filter label. I named the select explicitly and reran successfully. A separate dashboard bundle removed the initial Vite chunk-size warning. Lint, production build and formatting checks passed. The development server started on 127.0.0.1:5173.
