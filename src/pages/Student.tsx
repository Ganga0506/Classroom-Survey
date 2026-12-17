import { useEffect, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { studentClient } from "../lib/supabase";
import {
  hasSubmissionReceipt,
  rememberSubmission,
  studentToken,
} from "../lib/participation";

type Question = {
  id: string;
  question_text: string;
  choices: { id: string; choice_text: string }[];
};
type Active = {
  status: "active";
  survey: { id: string; title: string; description: string | null };
  questions: Question[];
};
type State =
  | Active
  | {
      status:
        | "loading"
        | "network"
        | "success"
        | "duplicate"
        | "closed"
        | "not_found";
    };
const messages = {
  loading: "Loading survey…",
  network: "Could not load the survey. Check your connection.",
  success: "Thank you! Your response has been recorded.",
  duplicate: "You have already submitted a response to this survey.",
  closed: "This survey is no longer accepting responses.",
  not_found: "Survey not found.",
};
export default function Student() {
  const { slug = "" } = useParams();
  return <StudentForm key={slug} slug={slug} />;
}
function StudentForm({ slug }: { slug: string }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const request = new AbortController();
    async function load() {
      try {
        const { data, error } = await studentClient!
          .rpc("lookup_survey", { p_slug: slug })
          .abortSignal(request.signal);
        if (error || !data) throw Error();
        if (!request.signal.aborted) {
          setState(
            data.status === "active" && hasSubmissionReceipt(data.survey.id)
              ? { status: "duplicate" }
              : data,
          );
        }
      } catch {
        if (!request.signal.aborted) setState({ status: "network" });
      }
    }
    void load();
    return () => request.abort();
  }, [attempt, slug]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (state.status !== "active" || busy) return;
    setError("");
    let token;
    try {
      token = studentToken();
    } catch {
      setError("Allow browser storage for this site, then submit again.");
      return;
    }
    setBusy(true);
    try {
      const { error, data } = await studentClient!.rpc(
        "submit_survey_response",
        {
          p_survey_id: state.survey.id,
          p_anonymous_token: token,
          p_answers: state.questions.map((q) => ({
            question_id: q.id,
            choice_id: answers[q.id],
          })),
        },
      );
      if (error?.message === "DUPLICATE_RESPONSE") {
        rememberSubmission(state.survey.id);
        setState({ status: "duplicate" });
      } else if (error?.message === "SURVEY_NOT_ACTIVE")
        setState({ status: "closed" });
      else if (
        error &&
        [
          "INVALID_QUESTION",
          "INVALID_CHOICE",
          "MISSING_REQUIRED_ANSWER",
        ].includes(error.message)
      )
        setError(
          "The questions have changed. Reload the survey and answer each question.",
        );
      else if (error || !data?.success) throw Error();
      else {
        rememberSubmission(state.survey.id);
        setState({ status: "success" });
      }
    } catch {
      setError(
        "Could not confirm your submission. Check your connection and submit again.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (state.status !== "active")
    return (
      <main className="student">
        <h1>Classroom Survey</h1>
        <p role="status">{messages[state.status]}</p>
        {state.status === "network" && (
          <button
            onClick={() => {
              setState({ status: "loading" });
              setAttempt((n) => n + 1);
            }}
          >
            Retry
          </button>
        )}
      </main>
    );
  return (
    <main className="student">
      <h1>{state.survey.title}</h1>
      {state.survey.description && <p>{state.survey.description}</p>}
      <form className="stack" onSubmit={submit}>
        {state.questions.map((q, i) => (
          <fieldset className="panel" disabled={busy} key={q.id}>
            <legend>
              {i + 1}. {q.question_text}
            </legend>
            {q.choices.map((c) => (
              <label className="option" key={c.id}>
                <input
                  type="radio"
                  required
                  name={q.id}
                  checked={answers[q.id] === c.id}
                  onChange={() => setAnswers({ ...answers, [q.id]: c.id })}
                />
                {c.choice_text}
              </label>
            ))}
          </fieldset>
        ))}
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          {busy ? "Submitting…" : "Submit"}
        </button>
      </form>
    </main>
  );
}
