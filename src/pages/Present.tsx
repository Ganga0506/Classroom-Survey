import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import QRCode from "qrcode";
import { supabase } from "../lib/supabase";
import { studentUrl } from "../lib/participation";

type Survey = {
  title: string;
  public_slug: string | null;
  status: string;
  responses: { count: number }[];
};
function JoinCode({ slug }: { slug: string }) {
  const [png, setPng] = useState("");
  const [error, setError] = useState("");
  let url = "";
  try {
    url = studentUrl(slug);
  } catch {
    /* Display configuration feedback below. */
  }
  useEffect(() => {
    if (!url) return;
    let current = true;
    QRCode.toDataURL(url, { type: "image/png", width: 1024, margin: 4 })
      .then((data) => {
        if (current) setPng(data);
      })
      .catch(() => {
        if (current)
          setError(
            "Could not generate the QR code. Use the student link below.",
          );
      });
    return () => {
      current = false;
    };
  }, [url]);
  if (!url)
    return (
      <p role="alert">
        Set VITE_PUBLIC_APP_URL to a valid HTTP or HTTPS address and restart
        Vite.
      </p>
    );
  return (
    <>
      {png && (
        <img
          className="join-code"
          src={png}
          alt="Scan to open the student survey"
        />
      )}
      {error && <p role="alert">{error}</p>}
      <a className="join-url" href={url}>
        {url}
      </a>
      {png && (
        <a href={png} download={`survey-${slug}.png`}>
          Download QR as PNG
        </a>
      )}
    </>
  );
}
export default function Present() {
  const { id = "" } = useParams();
  return <Presentation key={id} id={id} />;
}
function Presentation({ id }: { id: string }) {
  const [survey, setSurvey] = useState<Survey | null>(null);
  const [pollError, setPollError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const { data, error } = await supabase!
          .from("surveys")
          .select("title,status,public_slug,responses(count)")
          .eq("id", id)
          .abortSignal(controller.signal)
          .maybeSingle();
        if (error) throw error;
        if (controller.signal.aborted) return;
        setSurvey(data);
        setPollError(false);
        if (!data) {
          setMessage("Survey not found.");
          return;
        }
        if (data.status !== "active") return;
      } catch {
        if (controller.signal.aborted) return;
        setPollError(true);
      }
      timer = setTimeout(refresh, 5000);
    }
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [id, revision]);
  async function close() {
    if (
      busy ||
      !window.confirm(
        "Close this survey? Students will no longer be able to submit.",
      )
    )
      return;
    setBusy(true);
    try {
      const { error } = await supabase!.rpc("close_survey", {
        p_survey_id: id,
      });
      if (error) throw error;
      setSurvey((s) => (s ? { ...s, status: "closed" } : null));
      setMessage("");
    } catch {
      setMessage(
        "Could not confirm closure. Check the survey status before retrying.",
      );
    } finally {
      setBusy(false);
      setRevision((n) => n + 1);
    }
  }
  return (
    <main className="presentation">
      <Link to="/dashboard">Back to dashboard</Link>
      <h1>{survey?.title || "Present survey"}</h1>
      {pollError && <p role="alert">Could not refresh the survey. Retrying…</p>}
      {message && <p role="status">{message}</p>}
      {survey ? (
        <>
          {survey.status === "active" && survey.public_slug ? (
            <JoinCode key={survey.public_slug} slug={survey.public_slug} />
          ) : (
            <p role="status">This survey is {survey.status}.</p>
          )}
          <p className="count">Responses: {survey.responses[0].count}</p>
          <div className="actions">
            <Link to={`/surveys/${id}/results`}>View results</Link>
            {survey.status === "active" && (
              <button disabled={busy} onClick={close}>
                {busy ? "Closing…" : "Close survey"}
              </button>
            )}
          </div>
        </>
      ) : (
        !pollError && !message && <p>Loading survey…</p>
      )}
    </main>
  );
}
