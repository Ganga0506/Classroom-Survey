import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

function isPublicKey(value: string | undefined) {
  if (value?.startsWith("sb_publishable_")) return true;
  try {
    const payload = value!.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).role === "anon";
  } catch {
    return false;
  }
}

export const supabase = url && isPublicKey(key) ? createClient(url, key) : null;

// Public routes always use the project's public key, including on an instructor's device.
export const studentClient =
  url && isPublicKey(key)
    ? createClient(url, key, { accessToken: async () => null })
    : null;
