# Run the Classroom Survey database phase

Use a dedicated Supabase project. The migrations create new objects in its public schema. Run each migration once, in filename order. The test file can be run repeatedly.

## 1. Choose the project and restrict account creation

1. Sign in to the [Supabase Dashboard](https://supabase.com/dashboard). Select your Classroom Survey project. To create one, select **New project**, choose the organization, enter the project name and a database password, choose the region, then click **Create new project** and wait for provisioning.
2. Open **Authentication → Sign In / Providers**. Under **User Signups**, switch **Allow new users to sign up** off. Switch **Allow anonymous sign-ins** off as well. Click **Save changes** if shown. Refresh and check that both switches are off. A student with the browser key needs no Auth account. Every signed-in Auth account has instructor access.
3. On the same page, open the **Email** provider, enable email/password sign-in and save if needed. In **Authentication → Users**, verify that every existing account is an intended instructor before applying the migrations. [Supabase Auth settings](https://supabase.com/docs/guides/auth/general-configuration)

## 2. Create the instructor

1. Open **Authentication → Users → Add user → Create new user**.
2. Enter the instructor email and a strong password. Select **Auto Confirm User** so the account can sign in immediately. Click **Create user**.
3. Find the address in the user list, open the row, and verify the account is confirmed. Keep the password in your password manager. Instructor login in the React app belongs to Phase 3. [Supabase user management](https://supabase.com/docs/guides/auth/users)

## 3. Apply the SQL and run the tests

1. In the same project, click **SQL Editor** in the left sidebar. Click **New query** (the **+** in the query list). Use the default **postgres** database role and the primary database.
2. Open [the schema migration](migrations/20261217000100_schema.sql) locally. Copy the entire file, including its opening transaction and final commit. Paste into the empty query, clear any text selection, and click **Run**. Expect success, usually with no rows returned.
3. Open another **New query**. Repeat with [the RPC migration](migrations/20261217000200_rpcs.sql). Proceed after it succeeds.
4. Open a third **New query**, paste the entire [dashboard migration](migrations/20261217000300_dashboard.sql), and click **Run**. If you already ran the first two migrations, start here.
5. Open another **New query**. Copy the complete [database test](tests/database_phase.sql), paste, clear any selection, and click **Run**. If the editor highlights deletes, confirm the selected project and that the entire test ends in rollback followed by a result query. Run the full script together. It temporarily exercises activation, which can lock a previously active survey until rollback. Run it outside a live class.
6. Expect one result row reading **PASS — database checks completed and fixtures rolled back**. On any error, stop at that file, record the first error and SQLSTATE, and run `ROLLBACK;` if the editor reports an aborted transaction. A successful migration is already committed and can be skipped on a retry of the next file.
7. Open a new query and run the full [survey editor migration](migrations/20261217000400_editor.sql) once. In a separate query run the full [editor rollback test](tests/editor_phase.sql). Expect **PASS — editor checks completed and fixtures rolled back**. If the dashboard migration is already applied, start at this step.
8. In a new query run the full [results migration](migrations/20261217000500_results.sql) once. If the editor migration is already applied, start here. In another new query run the full [results rollback test](tests/results_phase.sql). Expect **PASS — results, export and duplication checks rolled back**.
9. Report the migration outcomes, the test result (or first error), and whether the two Auth switches are off. The role tests exercise database access. The Dashboard checks verify account provisioning. [Supabase database overview](https://supabase.com/docs/guides/database/overview)

## 4. Configure the local browser client

1. In the project header click **Connect**. In the app/framework settings select React or Vite if prompted. Copy the **Project URL** and the **Publishable key**. You can also find the publishable key under **Project Settings → API Keys**. For a legacy project choose **Legacy API Keys → anon**. Use only the publishable or legacy anon key for this app. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)
2. In the local `4095ClassroomSurvey` folder, duplicate `.env.example` as `.env.local` (or open the existing `.env.local`). Fill in the two values and save:

   ```dotenv
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_OR_LEGACY_ANON_KEY
   ```

3. From the project folder run `git check-ignore .env.local`. Expected output is `.env.local`. Restart Vite if it was running so it reloads the environment. Keep the local file and account credentials out of the SQL results you share.

## Dashboard hand test on an empty project

Use **New survey** to create a practice draft. Alternatively, open **SQL Editor → New query** and run this optional fixture once. It creates one disposable draft and does not activate it.

```sql
with survey as (
  insert into public.surveys (title) values ('Dashboard practice survey') returning id
), question as (
  insert into public.questions (survey_id, question_text, question_type, position)
  select id, 'Can you see this question?', 'true_false', 1 from survey returning id
)
insert into public.choices (question_id, choice_text, position)
select question.id, option.label, option.position
from question cross join (values ('True', 1), ('False', 2)) as option(label, position);
```

Refresh the dashboard after inserting the fixture. Activating a survey closes the current active survey, so test activation outside class. You can delete the practice survey and any copies when finished.
