import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { browserId } from "../lib/participation";
import { supabase } from "../lib/supabase";

type Choice = { id: string; text: string };
type Question = Choice & {
  type: "multiple_choice" | "true_false";
  choices: Choice[];
};
type Survey = {
  title: string;
  description: string;
  questions: Question[];
  status: string;
  updated_at: string | null;
  answered: boolean;
};
const blank: Survey = {
  title: "",
  description: "",
  questions: [],
  status: "draft",
  updated_at: null,
  answered: false,
};
const choice = (text = ""): Choice => ({ id: browserId(), text });
function moved<T>(items: T[], index: number, delta: number) {
  const copy = [...items];
  [copy[index], copy[index + delta]] = [copy[index + delta], copy[index]];
  return copy;
}
function Order({
  index,
  length,
  name,
  onMove,
}: {
  index: number;
  length: number;
  name: string;
  onMove: (delta: number) => void;
}) {
  return (
    <>
      <button
        type="button"
        disabled={!index}
        aria-label={`Move ${name} up`}
        onClick={() => onMove(-1)}
      >
        ↑
      </button>
      <button
        type="button"
        disabled={index === length - 1}
        aria-label={`Move ${name} down`}
        onClick={() => onMove(1)}
      >
        ↓
      </button>
    </>
  );
}
function validation(s: Survey) {
  const errors: Record<string, string> = {};
  if (!s.title.trim()) errors.title = "Enter a title before activating.";
  if (!s.questions.length)
    errors.questions = "Add at least one question before activating.";
  for (const q of s.questions) {
    if (q.choices.length < 2) errors[q.id] = "Add at least two choices.";
    if (q.type === "true_false" && q.choices.length !== 2)
      errors[q.id] = "True/false requires exactly two choices.";
    for (const c of q.choices)
      if (!c.text.trim()) errors[c.id] = "Enter choice text.";
  }
  return errors;
}

export default function Editor() {
  const { id } = useParams();
  return <EditorForm key={id ?? "new"} existingId={id} />;
}
function EditorForm({ existingId }: { existingId?: string }) {
  const navigate = useNavigate();
  const [id] = useState(() => existingId ?? browserId());
  const [survey, setSurvey] = useState<Survey>(blank);
  const [loading, setLoading] = useState(!!existingId);
  const [loadError, setLoadError] = useState(false);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!existingId) return;
    const controller = new AbortController();
    setLoading(true);
    setLoadError(false);
    async function load() {
      try {
        const { data, error } = await supabase!
          .rpc("load_survey_editor", { p_id: id })
          .abortSignal(controller.signal);
        if (error || !data) throw Error();
        if (!controller.signal.aborted) {
          setSurvey(data);
          setDirty(false);
        }
      } catch {
        if (!controller.signal.aborted) setLoadError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [existingId, id, reload]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const locked = ["active", "archived"].includes(survey.status);
  const contentLocked = locked || survey.answered;
  const errors = showErrors ? validation(survey) : {};
  function change(patch: Partial<Survey>) {
    setSurvey({ ...survey, ...patch });
    setDirty(true);
    setMessage("");
  }
  function questionChange(id: string, patch: Partial<Question>) {
    change({
      questions: survey.questions.map((q) =>
        q.id === id ? { ...q, ...patch } : q,
      ),
    });
  }
  async function save(activate: boolean) {
    if (busy || locked) return;
    if (activate) {
      setShowErrors(true);
      const firstError = Object.keys(validation(survey))[0];
      if (firstError) {
        document.getElementById(`editor-${firstError}`)?.focus();
        return;
      }
      if (
        !window.confirm(
          "Activate this survey? Any other active survey will close.",
        )
      )
        return;
    }
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await supabase!.rpc("save_survey_editor", {
        p_id: id,
        p_version: survey.updated_at,
        p_title: survey.title,
        p_description: survey.description,
        p_questions: survey.answered ? null : survey.questions,
        p_activate: activate,
      });
      if (error) {
        const messages: Record<string, string> = {
          SURVEY_CHANGED:
            "Another save changed this survey. Reload the editor before saving again.",
          SURVEY_READ_ONLY:
            "This survey is now read-only. Reload to see its status and duplicate it.",
          SURVEY_HAS_RESPONSES:
            "This survey has received responses. Reload to duplicate it or edit its details.",
        };
        setMessage(
          messages[error.message] ??
            (error.code === "PGRST202"
              ? "Apply the editor migration in Supabase and try again."
              : "Save could not be confirmed. Check your connection and reload to verify the saved version."),
        );
        return;
      }
      setDirty(false);
      setShowErrors(false);
      setSurvey({
        ...survey,
        updated_at: data.updated_at,
        status: data.status,
      });
      if (!existingId) navigate(`/surveys/${id}/edit`, { replace: true });
      setMessage(activate ? "Survey activated." : "Saved.");
    } catch {
      setMessage(
        "Save could not be confirmed. Check your connection and verify the survey on the dashboard.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function duplicate() {
    if (
      dirty &&
      !window.confirm("Duplicate the saved survey and discard unsaved changes?")
    )
      return;
    setBusy(true);
    try {
      const { data, error } = await supabase!.rpc("duplicate_survey", {
        p_survey_id: id,
      });
      if (error) throw Error();
      navigate(`/surveys/${data}/edit`);
    } catch {
      setMessage(
        "Could not confirm duplication. Check the dashboard before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }
  const back = (
    <Link
      to="/dashboard"
      onClick={(e) => {
        if (busy || (dirty && !window.confirm("Discard unsaved changes?")))
          e.preventDefault();
      }}
    >
      Back to dashboard
    </Link>
  );
  if (loading) return <main role="status">Loading survey…</main>;
  if (loadError)
    return (
      <main>
        {back}
        <p role="alert">
          Could not load this survey. Check the link, your connection and the
          editor migration.
        </p>
        <button onClick={() => setReload((n) => n + 1)}>Retry</button>
      </main>
    );
  return (
    <main className="editor">
      {back}
      <h1>{existingId ? "Edit survey" : "New survey"}</h1>
      {existingId && (
        <p className={`badge ${survey.status}`}>{survey.status}</p>
      )}
      {survey.status === "active" && (
        <p>
          <Link to={`/surveys/${id}/present`}>Present survey</Link>
        </p>
      )}
      {contentLocked && (
        <aside className="panel">
          <p>
            {locked
              ? `This survey is ${survey.status} and read-only.`
              : "Responses have been recorded. You can change the title and description; questions and choices are locked."}{" "}
            Duplicate it to edit a fresh draft.
          </p>
          <button disabled={busy} onClick={duplicate}>
            Duplicate
          </button>
        </aside>
      )}
      <fieldset disabled={busy || locked} className="stack">
        <label>
          Survey title
          <input
            id="editor-title"
            value={survey.title}
            onChange={(e) => change({ title: e.target.value })}
            aria-invalid={!!errors.title}
          />
          {errors.title && <span role="alert">{errors.title}</span>}
        </label>
        <label>
          Description (optional)
          <textarea
            value={survey.description}
            onChange={(e) => change({ description: e.target.value })}
          />
        </label>
        <fieldset disabled={contentLocked} className="stack">
          <legend>Questions</legend>
          {survey.questions.map((q, i) => (
            <section className="panel stack" key={q.id}>
              <div className="card-title">
                <h2>Question {i + 1}</h2>
                <Order
                  index={i}
                  length={survey.questions.length}
                  name={`question ${i + 1}`}
                  onMove={(delta) =>
                    change({ questions: moved(survey.questions, i, delta) })
                  }
                />
              </div>
              <label>
                Question text
                <input
                  value={q.text}
                  onChange={(e) =>
                    questionChange(q.id, { text: e.target.value })
                  }
                />
              </label>
              <label>
                Question type
                <select
                  aria-label="Question type"
                  value={q.type}
                  onChange={(e) => {
                    const type = e.target.value as Question["type"];
                    if (type === "true_false") {
                      if (
                        q.choices.some((c) => c.text.trim()) &&
                        !window.confirm(
                          "Replace the current choices with True and False?",
                        )
                      )
                        return;
                      questionChange(q.id, {
                        type,
                        choices: [choice("True"), choice("False")],
                      });
                    } else questionChange(q.id, { type });
                  }}
                >
                  <option value="multiple_choice">Multiple choice</option>
                  <option value="true_false">True / False</option>
                </select>
              </label>
              {q.choices.map((c, j) => (
                <div key={c.id} className="choice-row">
                  <label>
                    Choice {j + 1}
                    <input
                      id={`editor-${c.id}`}
                      value={c.text}
                      aria-invalid={!!errors[c.id]}
                      onChange={(e) =>
                        questionChange(q.id, {
                          choices: q.choices.map((item) =>
                            item.id === c.id
                              ? { ...item, text: e.target.value }
                              : item,
                          ),
                        })
                      }
                    />
                    {errors[c.id] && <span role="alert">{errors[c.id]}</span>}
                  </label>
                  <div className="actions">
                    <Order
                      index={j}
                      length={q.choices.length}
                      name={`choice ${j + 1}`}
                      onMove={(delta) =>
                        questionChange(q.id, {
                          choices: moved(q.choices, j, delta),
                        })
                      }
                    />
                    <button
                      onClick={() => {
                        if (window.confirm(`Delete choice ${j + 1}?`))
                          questionChange(q.id, {
                            choices: q.choices.filter(
                              (item) => item.id !== c.id,
                            ),
                          });
                      }}
                    >
                      Delete choice
                    </button>
                  </div>
                </div>
              ))}
              {errors[q.id] && (
                <p id={`error-${q.id}`} role="alert">
                  {errors[q.id]}
                </p>
              )}
              <div className="actions">
                <button
                  id={`editor-${q.id}`}
                  aria-describedby={errors[q.id] ? `error-${q.id}` : undefined}
                  onClick={() =>
                    questionChange(q.id, { choices: [...q.choices, choice()] })
                  }
                >
                  Add choice
                </button>
                <button
                  onClick={() => {
                    if (
                      window.confirm(
                        `Delete question ${i + 1} and its choices?`,
                      )
                    )
                      change({
                        questions: survey.questions.filter(
                          (item) => item.id !== q.id,
                        ),
                      });
                  }}
                >
                  Delete question
                </button>
              </div>
            </section>
          ))}
          {errors.questions && (
            <p id="error-questions" role="alert">
              {errors.questions}
            </p>
          )}
          <button
            id="editor-questions"
            aria-describedby={errors.questions ? "error-questions" : undefined}
            onClick={() =>
              change({
                questions: [
                  ...survey.questions,
                  {
                    ...choice(),
                    type: "multiple_choice",
                    choices: [choice(), choice()],
                  },
                ],
              })
            }
          >
            Add question
          </button>
        </fieldset>
        {!locked && (
          <div className="actions">
            <button onClick={() => save(false)}>
              {survey.answered ? "Save details" : "Save draft"}
            </button>
            <button className="primary" onClick={() => save(true)}>
              Activate
            </button>
          </div>
        )}
      </fieldset>
      <p role="status">{busy ? "Working…" : message}</p>
    </main>
  );
}
