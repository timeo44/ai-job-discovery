// Gemeinsame Helfer der Edge Functions: CORS, JSON-Antworten, Authentifizierung.
import { createClient, type SupabaseClient, type User } from "npm:@supabase/supabase-js@2";

const ALLOWED = (Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);

/** Ohne ALLOWED_ORIGINS sind alle Ursprünge zugelassen; der Schutz liegt in der JWT-Prüfung. */
export function cors(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const allow = !ALLOWED.length ? "*" : ALLOWED.includes(origin) ? origin : ALLOWED[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

export const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json" } });

/** Client mit Service Role: umgeht RLS, nur serverseitig verwenden. */
export function admin(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
}

/** Liest den angemeldeten Nutzer aus dem Authorization-Header; null, wenn das Token fehlt oder ungültig ist. */
export async function userFrom(req: Request): Promise<User | null> {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await admin().auth.getUser(token);
  return error ? null : data.user;
}

/** Zeitkonstanter Vergleich für das Cron-Geheimnis. */
export function isCron(req: Request): boolean {
  const expected = Deno.env.get("CRON_SECRET") ?? "", got = req.headers.get("x-cron-secret") ?? "";
  if (!expected || expected.length !== got.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}
