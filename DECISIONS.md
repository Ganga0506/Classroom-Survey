# Classroom Survey decisions

| Topic | Decision | Comparison with DATABASE.md and the other specs |
| --- | --- | --- |
| Student link | Use `/s/:slug`. Resolve the public slug to the survey. | API and UI agree. TODO Phase 7 names a survey ID. DATABASE §6 supports slugs and also permits direct UUIDs. The slug is the selected option. |
| Survey columns | Include unique `public_slug` and automatically maintained `updated_at`. | DATABASE §§3–4 and API §2 agree. The app schema summary omits both fields, as well as the database design's creation timestamps on questions, choices and answers. |
| Retention | Keep submissions permanently unless the instructor explicitly deletes the survey. With existing responses, offer Archive and require a stronger confirmation explaining permanent loss. | This qualifies the app spec and TODO's permanent-history language. DATABASE §13, API deletion and UI §11 agree on cascading survey deletion. The content lock below protects historical answers after closure. |
| Closed links | Use a database function that looks up a single slug. Return the active survey needed for participation, a closed status, or a not-found status. Never expose response data. | UI requires distinct messages. DATABASE §8 and API §9 describe active-only reads, which alone cannot distinguish closed from missing. A status-only result for a closed slug extends the public contract while preserving active-only row access. |
| CSV | Use the actual question text for each question column header, alongside response ID and submission timestamp. | API §12 specifies question text but illustrates numbered placeholders. DATABASE has the question text and leaves CSV formatting open. |

## Database rules

- The first response freezes all questions and choices, including their text, membership and order. Database triggers enforce the freeze through closure and archival. Duplicate the survey into a fresh draft with fresh question and choice IDs and zero responses to edit its content. Explicit whole-survey deletion still cascades.
- Student submissions go through one atomic RPC. A nonblank anonymous token is required and unique within each survey. The same token may participate in a different survey.
- Every authenticated user is an instructor. Disable public sign-ups and anonymous Auth sign-ins in Supabase. Students use the unauthenticated Data API role.
- Drafts may be incomplete. Activation requires a nonblank title, at least one question and at least two choices per question. Every choice must have nonblank text. True/false questions require exactly two choices.
- A submission must contain exactly one valid choice for every survey question. An unanswered question in results can occur when a survey has zero submissions.
