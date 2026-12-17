import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Outlet, Route, Routes } from "react-router-dom";
import { AuthProvider, ProtectedRoutes } from "./components/Auth";
import { Home } from "./pages/Home";
import { Login } from "./pages/Login";

import "./styles.css";

const Dashboard = lazy(() =>
  import("./pages/Dashboard").then(({ Dashboard }) => ({ default: Dashboard })),
);

const Present = lazy(() => import("./pages/Present"));
const Student = lazy(() => import("./pages/Student"));
const Editor = lazy(() => import("./pages/Editor"));
const editorPage = (
  <Suspense fallback={<main role="status">Loading editor…</main>}>
    <Editor />
  </Suspense>
);

const Results = lazy(() => import("./pages/Results"));
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route
          path="/s/:slug"
          element={
            <Suspense fallback={<main>Loading survey…</main>}>
              <Student />
            </Suspense>
          }
        />
        <Route
          element={
            <AuthProvider>
              <Outlet />
            </AuthProvider>
          }
        >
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
            <Route
              path="/surveys/:id/present"
              element={
                <Suspense fallback={<main>Loading presentation…</main>}>
                  <Present />
                </Suspense>
              }
            />
            <Route path="/surveys/new" element={editorPage} />
            <Route path="/surveys/:id/edit" element={editorPage} />
            <Route
              path="/surveys/:id/results"
              element={
                <Suspense fallback={<main>Loading results…</main>}>
                  <Results />
                </Suspense>
              }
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
        </Route>
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
