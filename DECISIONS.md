# Classroom Survey decisions

| Topic | Decision | Comparison with DATABASE.md and the other specs |
| --- | --- | --- |
| Student link | Use `/s/:slug`. Resolve the public slug to the survey. | API and UI agree. TODO Phase 7 names a survey ID. DATABASE §6 supports slugs and also permits direct UUIDs. The slug is the selected option. |
| Survey columns | Include unique `public_slug` and automatically maintained `updated_at`. | DATABASE §§3–4 and API §2 agree. The app schema summary omits both fields, as well as the database design's creation timestamps on questions, choices and answers. |
| Retention | Keep submissions permanently unless the instructor explicitly deletes the survey. With existing responses, offer Archive and require a stronger confirmation explaining permanent loss. | This qualifies the app spec and TODO's permanent-history language. DATABASE §13, API deletion and UI §11 agree on cascading survey deletion. Editing a closed survey is a separate unresolved risk below. |
| Closed links | Use a database function that looks up a single slug. Return the active survey needed for participation, a closed status, or a not-found status. Never expose response data. | UI requires distinct messages. DATABASE §8 and API §9 describe active-only reads, which alone cannot distinguish closed from missing. A status-only result for a closed slug extends the public contract while preserving active-only row access. |
| CSV | Use the actual question text for each question column header, alongside response ID and submission timestamp. | API §12 specifies question text but illustrates numbered placeholders. DATABASE has the question text and leaves CSV formatting open. |

## Issues for the schema and later phases

- Historical fidelity requires more than retaining response rows. TODO permits editing after closure. In DATABASE §3, deleting a question cascades to its answers, deleting a choice clears its answer references, and editing labels changes historical meaning. Decide how to protect answered survey content before implementing edits.
- API requires atomic submission through an RPC. DATABASE §9 also describes anonymous INSERT access. Direct student writes could bypass validation. Scope insertion privileges to the submission function when designing permissions.
- TODO and API require duplicate rejection. DATABASE §3 allows null tokens and describes uniqueness as optional. The submission path needs a required token and concurrency-safe enforcement.
- DATABASE §10's sample grants instructor privileges to every authenticated account. That meets the single-instructor requirement only if account provisioning is restricted to instructors.
- The app requires at least one question per survey. The API creation example accepts only metadata. Define when question completeness is enforced for drafts and activation.
- The submission API reports missing required answers, while TODO calls for labeling unanswered questions. The schema has no required/optional flag. Clarify whether unanswered refers to optional questions or questions with zero responses.
