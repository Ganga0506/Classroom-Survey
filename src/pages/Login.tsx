import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../components/Auth";
import { supabase } from "../lib/supabase";

export function Login() {
  const { session, loading, failed } = useAuth();
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const from = location.state?.from;
  if (session)
    return (
      <Navigate
        replace
        to={
          typeof from === "string" && /^\/(dashboard$|surveys\/)/.test(from)
            ? from
            : "/dashboard"
        }
      />
    );
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: String(fields.get("email")).trim(),
        password: String(fields.get("password")),
      });
      if (error)
        setError(
          error.code === "invalid_credentials"
            ? "Check your email and password and try again."
            : "Sign-in failed. Check your connection and try again.",
        );
    } catch {
      setError("Could not reach the sign-in service. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="narrow">
      <Link to="/">Classroom Survey</Link>
      <h1>Instructor login</h1>
      <form onSubmit={login} className="panel stack">
        <label>
          Email
          <input required name="email" type="email" autoComplete="username" />
        </label>
        <label>
          Password
          <input
            required
            name="password"
            type="password"
            autoComplete="current-password"
          />
        </label>
        {failed && (
          <p role="alert">
            Check the Supabase settings in .env.local and reload this page.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy || loading || !supabase}>
          {busy ? "Signing in…" : "Log in"}
        </button>
      </form>
    </main>
  );
}
