import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { supabase } from "../lib/supabase";

const AuthContext = createContext<{
  session: Session | null;
  loading: boolean;
  failed: boolean;
}>({ session: null, loading: true, failed: false });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState({
    session: null as Session | null,
    loading: true,
    failed: false,
  });
  useEffect(() => {
    if (!supabase) {
      setAuth({ session: null, loading: false, failed: true });
      return;
    }
    let current = true;
    let receivedEvent = false;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      receivedEvent = true;
      if (current) setAuth({ session, loading: false, failed: false });
    });
    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (current && !receivedEvent)
          setAuth({ session: data.session, loading: false, failed: !!error });
      })
      .catch(() => {
        if (current && !receivedEvent)
          setAuth({ session: null, loading: false, failed: true });
      });
    return () => {
      current = false;
      data.subscription.unsubscribe();
    };
  }, []);
  return <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  return useContext(AuthContext);
}
export function ProtectedRoutes() {
  const { session, loading } = useAuth();
  const location = useLocation();
  if (loading) return <main role="status">Checking your session…</main>;
  if (!session)
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet key={session.user.id} />;
}
