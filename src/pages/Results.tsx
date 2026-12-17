import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  BarChart,
  Bar,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import { supabase } from "../lib/supabase";
import { resultsCsv } from "../lib/resultsCsv";

type Choice = { id: string; text: string; count: number; percentage: number };
type Question = {
  id: string;
  text: string;
  unanswered: number;
  choices: Choice[];
};
type ResultsData = {
  title: string;
  status: string;
  response_count: number;
  questions: Question[];
};

function QuestionResult({
  question,
  total,
  index,
}: {
  question: Question;
  total: number;
  index: number;
}) {
  return (
    <section className="panel result-question">
      <h2>
        {index + 1}. {question.text || "Untitled question"}
      </h2>
      {question.choices.length > 0 && (
        <>
          <ResponsiveContainer
            width="100%"
            height={Math.max(110, question.choices.length * 32 + 32)}
          >
            <BarChart
              layout="vertical"
              data={question.choices}
              margin={{ left: 0, right: 16, top: 6, bottom: 0 }}
            >
              <XAxis
                type="number"
                allowDecimals={false}
                domain={[0, Math.max(total, 1)]}
              />
              <YAxis
                type="category"
                dataKey="text"
                width={95}
                interval={0}
                tickFormatter={(s: string) =>
                  s.length > 13 ? s.slice(0, 12) + "…" : s
                }
              />
              <Tooltip />
              <Bar
                dataKey="count"
                name="Responses"
                fill="#125e52"
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
          <table>
            <thead>
              <tr>
                <th>Choice</th>
                <th>Responses</th>
                <th>% of all responses</th>
              </tr>
            </thead>
            <tbody>
              {question.choices.map((c) => (
                <tr key={c.id}>
                  <th scope="row">{c.text}</th>
                  <td>{c.count}</td>
                  <td>{c.percentage}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <p>
        {total === 0
          ? "Unanswered · No responses yet."
          : `Unanswered: ${question.unanswered}`}
      </p>
    </section>
  );
}
export default function Results() {
  const { id = "" } = useParams();
  return <Report key={id} id={id} />;
}
function Report({ id }: { id: string }) {
  const [data, setData] = useState<ResultsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exportError, setExportError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [exporting, setExporting] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      try {
        const result = await supabase!
          .rpc("survey_results", { p_survey_id: id })
          .abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (result.error) throw result.error;
        setData(result.data);
        if (!result.data) setError("Survey not found.");
      } catch {
        if (!controller.signal.aborted)
          setError("Could not load results. Check your connection and retry.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [id, refresh]);
  async function download() {
    setExporting(true);
    setExportError("");
    try {
      const { data, error } = await supabase!.rpc("survey_export", {
        p_survey_id: id,
      });
      if (error || !data) throw Error();
      const url = URL.createObjectURL(resultsCsv(data));
      const a = document.createElement("a");
      a.href = url;
      a.download = `survey-${id}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setExportError("Could not export responses. Please try again.");
    } finally {
      setExporting(false);
    }
  }
  return (
    <main>
      <Link to="/dashboard">Back to dashboard</Link>
      <h1>{data?.title.trim() || "Survey results"}</h1>
      <div className="actions">
        <button disabled={loading} onClick={() => setRefresh((n) => n + 1)}>
          Refresh
        </button>
        {data && (
          <>
            <button disabled={exporting || loading} onClick={download}>
              {exporting ? "Exporting…" : "Export CSV"}
            </button>
            {data.status === "active" ? (
              <Link to={`/surveys/${id}/present`}>Present QR</Link>
            ) : (
              <button
                disabled
                title="Activate the survey to present its QR code"
              >
                Present QR
              </button>
            )}
          </>
        )}
      </div>
      {loading && <p role="status">Loading results…</p>}
      {error && <p role="alert">{error}</p>}
      {exportError && <p role="alert">{exportError}</p>}
      {data && !loading && !error && (
        <>
          <p className="count">
            {data.response_count}{" "}
            {data.response_count === 1 ? "response" : "responses"}
          </p>
          {!data.response_count && <p>No responses yet.</p>}
          {!data.questions.length && <p>This survey has no questions.</p>}
          <div className="stack">
            {data.questions.map((q, i) => (
              <QuestionResult
                key={q.id}
                question={q}
                index={i}
                total={data.response_count}
              />
            ))}
          </div>
        </>
      )}
    </main>
  );
}
