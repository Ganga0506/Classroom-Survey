import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { AuthProvider, ProtectedRoutes } from "./components/Auth";
import { Home } from "./pages/Home";
import { Login } from "./pages/Login";

import "./styles.css";

const Dashboard = lazy(() =>
  import("./pages/Dashboard").then(({ Dashboard }) => ({ default: Dashboard })),
);

const Editor = lazy(() => import("./pages/Editor"));
const editorPage = (
  <Suspense fallback={<main role="status">Loading editor…</main>}>
    <Editor />
  </Suspense>
);

function Placeholder({ title }: { title: string }) {
  return (
    <main>
      <Link to="/dashboard">Back to dashboard</Link>
      <h1>{title}</h1>
      <p>This page is a placeholder for a later phase.</p>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route element={<ProtectedRoutes />}>
            <Route
              path="/dashboard"
              element={
                <Suspense
                  fallback={<main role="status">Loading dashboard…</main>}
                >
                  <Dashboard />
                </Suspense>
              }
            />
            <Route path="/surveys/new" element={editorPage} />
            <Route path="/surveys/:id/edit" element={editorPage} />
            <Route
              path="/surveys/:id/results"
              element={<Placeholder title="Survey results" />}
            />
          </Route>
          <Route
            path="*"
            element={
              <main>
                <h1>Page not found</h1>
                <Link to="/">Go home</Link>
              </main>
            }
          />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
