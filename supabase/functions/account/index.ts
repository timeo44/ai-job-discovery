// Edge Function `account`: löscht das eigene Konto samt Dateien und Daten.
// Erfordert ein gültiges Nutzer-Token; gelöscht wird ausschliesslich der Aufrufer selbst.
import { admin, cors, json, userFrom } from "../_shared/http.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  const user = await userFrom(req);
  if (!user) return json(req, { error: "Nicht angemeldet" }, 401);
  const { action } = await req.json().catch(() => ({}));
  if (action !== "delete") return json(req, { error: "Unbekannte Aktion" }, 400);

  const sb = admin();
  // 1) Dateien im privaten Bucket entfernen (<user_id>/<dokument_id>/<datei>).
  const { data: folders } = await sb.storage.from("documents").list(user.id, { limit: 1000 });
  for (const folder of folders ?? []) {
    const { data: files } = await sb.storage.from("documents").list(`${user.id}/${folder.name}`, { limit: 1000 });
    const paths = (files ?? []).map((f) => `${user.id}/${folder.name}/${f.name}`);
    if (paths.length) await sb.storage.from("documents").remove(paths);
  }
  // 2) Nutzer löschen – alle Tabellenzeilen folgen per ON DELETE CASCADE.
  const { error } = await sb.auth.admin.deleteUser(user.id);
  if (error) return json(req, { error: error.message }, 500);
  return json(req, { ok: true });
});
