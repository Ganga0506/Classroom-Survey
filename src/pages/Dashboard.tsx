import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../components/Auth";
import { supabase } from "../lib/supabase";

const statuses = ["draft", "active", "closed", "archived"] as const;
type Status = (typeof statuses)[number];
type Survey = {
  id: string;
  title: string;
  status: Status;
  created_at: string;
  responses: { count: number }[];
};
type Action = "Activate" | "Close" | "Duplicate" | "Archive" | "Delete";
type Selection = { action: Action; survey: Survey };

const rpc = {
  Activate: "activate_survey",
  Close: "close_survey",
  Duplicate: "duplicate_survey",
  Archive: "archive_survey",
  Delete: "delete_survey",
};
const problems: Record<string, string> = {
  TITLE_REQUIRED: "Add a title before activating this survey.",
  QUESTION_REQUIRED: "Add at least one question before activating this survey.",
  INVALID_CHOICES:
    "Each question needs at least two non-empty choices. True/false questions need exactly two.",
  RESPONSE_COUNT_CHANGED:
    "The response count changed. Review the updated count and confirm again.",
  SURVEY_NOT_FOUND: "This survey no longer exists. Refresh the list.",
  SURVEY_NOT_ACTIVE: "This survey is no longer active. Refresh the list.",
  SURVEY_ARCHIVED:
    "Archived surveys cannot be activated. Duplicate the survey to start a draft.",
};
function dayAfter(date: string) {
  const day = new Date(date + "T00:00:00");
  day.setDate(day.getDate() + 1);
  return day;
}
function label(s: Survey) {
  return s.title.trim() || "Untitled survey";
}
function Confirm({
  selection,
  busy,
  onCancel,
  onConfirm,
}: {
  selection: Selection;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const { action, survey } = selection;
  const count = survey.responses[0].count;
  const messages = {
    Activate:
      "Students will be able to submit. Any other active survey will close.",
    Close:
      "Students will no longer be able to submit. Existing responses will be kept.",
    Duplicate:
      "Create an editable draft with the same questions and choices and no responses.",
    Archive:
      "Move this survey to the archive and keep its results. Student submissions will be closed.",
    Delete: count
      ? `Permanently delete this survey and all ${count} recorded response${count === 1 ? "" : "s"} and their answers? This cannot be undone. Archive the survey to keep its results.`
      : "Permanently delete this survey and its questions? This cannot be undone.",
  };
  return (
    <dialog
      ref={dialog}
      aria-labelledby="confirm-title"
      aria-describedby="confirm-body"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <h2 id="confirm-title">
        {action} “{label(survey)}”?
      </h2>
      <p id="confirm-body">{messages[action]}</p>
      <div className="actions">
        <button autoFocus disabled={busy} onClick={onCancel}>
          Cancel
        </button>
        <button
          className={action === "Delete" ? "danger" : "primary"}
          disabled={busy}
          onClick={onConfirm}
        >
          {busy
            ? "Working…"
            : action === "Delete" && count > 0
              ? "Delete survey and responses"
              : action}
        </button>
      </div>
    </dialog>
  );
}

export function Dashboard() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [surveys, setSurveys] = useState<Survey[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [through, setThrough] = useState("");
  const [filter, setFilter] = useState("all");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setLoadError(false);
      try {
        const rows: Survey[] = [];
        const pageSize = 100;
        for (let start = 0; ; start += pageSize) {
          const { data, error } = await supabase!
            .from("surveys")
            .select("id,title,status,created_at,responses(count)")
            .order("created_at", { ascending: false })
            .order("id")
            .range(start, start + pageSize - 1)
            .abortSignal(controller.signal);
          if (error) throw error;
          rows.push(...(data as Survey[]));
          if (data.length < pageSize) break;
        }
        if (!controller.signal.aborted) setSurveys(rows);
      } catch {
        if (!controller.signal.aborted) setLoadError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [refresh]);
  async function logout() {
    setBusy(true);
    setMessage("");
    try {
      const { error } = await supabase!.auth.signOut({ scope: "local" });
      if (error) throw error;
    } catch {
      setMessage("Could not log out. Check your connection and retry.");
    } finally {
      setBusy(false);
    }
  }
  async function confirm() {
    if (!selection || busy) return;
    const { action, survey } = selection;
    setBusy(true);
    setMessage("");
    try {
      const args = {
        p_survey_id: survey.id,
        ...(action === "Delete"
          ? { p_confirmed_count: survey.responses[0].count }
          : {}),
      };
      const { data, error } = await supabase!.rpc(rpc[action], args);
      if (error) {
        setMessage(
          problems[error.message] ||
            (error.code === "PGRST202"
              ? "Apply the dashboard migration in Supabase, then retry."
              : "Could not complete the action. Refresh the dashboard and check the survey before retrying."),
        );
      } else if (action === "Duplicate") {
        navigate(`/surveys/${data}/edit`);
        return;
      } else {
        setMessage(
          `“${label(survey)}” ${{ Activate: "activated", Close: "closed", Archive: "archived", Delete: "deleted" }[action]}.`,
        );
      }
    } catch {
      setMessage(
        "The connection was interrupted. Check the survey before retrying.",
      );
    } finally {
      setBusy(false);
      setSelection(null);
      setRefresh((n) => n + 1);
    }
  }
  const visible = surveys.filter(
    (s) =>
      (filter === "all" || s.status === filter) &&
      label(s).toLowerCase().includes(search.trim().toLowerCase()) &&
      (!from || new Date(s.created_at) >= new Date(from + "T00:00:00")) &&
      (!through || new Date(s.created_at) < dayAfter(through)),
  );
  return (
    <main>
      <header>
        <div>
          <Link to="/">Classroom Survey</Link>
          <h1>Dashboard</h1>
        </div>
        <div className="account">
          <span>{session?.user.email}</span>
          <button disabled={busy} onClick={logout}>
            Log out
          </button>
        </div>
      </header>
      <div className="filters">
        <label>
          Search by title
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label>
          Status
          <select
            aria-label="Status"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">All statuses</option>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {s[0].toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Created from
          <input
            type="date"
            value={from}
            max={through || undefined}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label>
          Created through
          <input
            type="date"
            value={through}
            min={from || undefined}
            onChange={(e) => setThrough(e.target.value)}
          />
        </label>
        <Link className="primary" to="/surveys/new">
          New survey
        </Link>
      </div>
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
      {loading ? (
        <p role="status">Loading surveys…</p>
      ) : loadError ? (
        <div className="panel" role="alert">
          Could not load surveys. Check your connection.{" "}
          <button onClick={() => setRefresh((n) => n + 1)}>Retry</button>
        </div>
      ) : !visible.length ? (
        <div className="panel">
          {surveys.length
            ? "No surveys match your search."
            : "You have not created any surveys yet."}
        </div>
      ) : (
        <ul className="survey-list">
          {visible.map((s) => {
            const actions: Action[] = [
              s.status === "active" ? "Close" : "Activate",
              "Duplicate",
              "Archive",
              "Delete",
            ];
            return (
              <li key={s.id} className="panel">
                <div className="card-title">
                  <h2>{label(s)}</h2>
                  <span className={`badge ${s.status}`}>{s.status}</span>
                </div>
                <p className="meta">
                  Created{" "}
                  <time dateTime={s.created_at}>
                    {new Date(s.created_at).toLocaleDateString(undefined, {
                      dateStyle: "medium",
                    })}
                  </time>{" "}
                  · {s.responses[0].count} responses
                </p>
                <div className="actions">
                  {s.status !== "active" && s.status !== "archived" && (
                    <Link to={`/surveys/${s.id}/edit`}>Edit</Link>
                  )}
                  {s.status === "active" && (
                    <Link to={`/surveys/${s.id}/present`}>Present survey</Link>
                  )}
                  <Link to={`/surveys/${s.id}/results`}>View results</Link>
                  {actions
                    .filter(
                      (a) =>
                        s.status !== "archived" ||
                        (a !== "Archive" && a !== "Activate"),
                    )
                    .map((action) => (
                      <button
                        key={action}
                        disabled={busy}
                        onClick={() => setSelection({ action, survey: s })}
                      >
                        {action}
                      </button>
                    ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {selection && (
        <Confirm
          selection={selection}
          busy={busy}
          onCancel={() => setSelection(null)}
          onConfirm={confirm}
        />
      )}
    </main>
  );
}
