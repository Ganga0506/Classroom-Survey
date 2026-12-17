type ExportData = {
  survey: {
    id: string;
    title: string;
    description: string | null;
    status: string;
    created_at: string;
  };
  questions: { id: string; text: string }[];
  responses: {
    id: string;
    submitted_at: string;
    answers: Record<string, string | null>;
  }[];
};

function csvRow(values: string[]) {
  return (
    values
      .map((value) => {
        // Treat formula-like inputs as text, including in metadata and headers.
        const text = /^\s*[=+@＝＋＠－-]|^[\t\r\n]/u.test(value)
          ? "'" + value
          : value;
        return '"' + text.replaceAll('"', '""') + '"';
      })
      .join(",") + "\r\n"
  );
}

export function resultsCsv({ survey, questions, responses }: ExportData) {
  const rows = [
    csvRow([
      "response_id",
      "submitted_at",
      "survey_id",
      "survey_title",
      "survey_description",
      "survey_status",
      "survey_created_at",
      ...questions.map((q) => q.text),
    ]),
  ];
  for (const r of responses) {
    rows.push(
      csvRow([
        r.id,
        r.submitted_at,
        survey.id,
        survey.title,
        survey.description ?? "",
        survey.status,
        survey.created_at,
        ...questions.map((q) => r.answers[q.id] ?? ""),
      ]),
    );
  }
  return new Blob(["\uFEFF", ...rows], { type: "text/csv;charset=utf-8" });
}
