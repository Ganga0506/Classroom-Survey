export function browserId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

export function studentToken() {
  const key = "classroom-survey.student-token";
  let token = localStorage.getItem(key);
  if (!token?.trim()) {
    token = browserId();
    localStorage.setItem(key, token);
  }
  return token;
}

function receiptKey(surveyId: string) {
  return `classroom-survey.submitted.${surveyId}`;
}

export function hasSubmissionReceipt(surveyId: string) {
  try {
    return localStorage.getItem(receiptKey(surveyId)) === "1";
  } catch {
    return false;
  }
}

export function rememberSubmission(surveyId: string) {
  try {
    localStorage.setItem(receiptKey(surveyId), "1");
  } catch {
    // Storage can be unavailable. Keep the server-confirmed outcome on screen.
  }
}

export function studentUrl(slug: string) {
  const base =
    import.meta.env.VITE_PUBLIC_APP_URL?.trim() || window.location.origin;
  const url = new URL(base);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw Error("Invalid public app URL");
  url.pathname =
    url.pathname.replace(/\/$/, "") + "/s/" + encodeURIComponent(slug);
  url.search = "";
  url.hash = "";
  return url.href;
}
