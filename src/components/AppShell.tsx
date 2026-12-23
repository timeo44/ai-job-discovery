"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { Session } from "@supabase/supabase-js";
import {
  Bell, Bookmark, ChartColumn, Files, LayoutDashboard, LogOut, Map as MapIcon, Menu, MessageCircle, Moon, RefreshCw, Search,
  Settings, SquareKanban, Sun, Target, User, X,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { ALLOW_SIGNUP, DEMO_MODE, GOOGLE_LOGIN, HAS_BACKEND, makeRepo, supabase } from "@/lib/repo";
import { fmtAgo } from "@/lib/jobs";
import { useT } from "@/lib/i18n";
import JobDetail from "./JobDetail";
import { FilterPanel } from "./Filters";
import { Sheet } from "./ui";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard }, { href: "/karte/", label: "Jobkarte", icon: MapIcon },
  { href: "/suche/", label: "Jobsuche", icon: Search }, { href: "/matches/", label: "Meine Matches", icon: Target },
  { href: "/gespeichert/", label: "Gespeicherte Jobs", icon: Bookmark }, { href: "/bewerbungen/", label: "Meine Bewerbungen", icon: SquareKanban },
  { href: "/assistent/", label: "KI-Assistent", icon: MessageCircle }, { href: "/statistiken/", label: "Statistiken", icon: ChartColumn },
  { href: "/profil/", label: "Mein Profil", icon: User }, { href: "/dokumente/", label: "Dokumente", icon: Files },
  { href: "/einstellungen/", label: "Einstellungen", icon: Settings },
];
const MOBILE = [NAV[0], NAV[1], NAV[2], NAV[5]];

function useApplyTheme() {
  const theme = useStore((s) => s.settings.theme);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => { const t = theme === "system" ? (mq.matches ? "dark" : "light") : theme; document.documentElement.dataset.theme = t; try { localStorage.setItem("ajd:theme", t); } catch {} };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);
}

function Brand() {
  return (
    <span className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
      <span aria-hidden className="grid h-6 w-6 place-items-center rounded-md bg-text text-bg num text-[11px]">92</span>
      Job Discovery
    </span>
  );
}

function Setup() {
  return (
    <main className="mx-auto max-w-xl px-6 py-20">
      <Brand />
      <h1 className="mt-8 text-2xl font-semibold">Backend noch nicht verbunden</h1>
      <p className="mt-3 text-muted">Diese Anwendung ist passwortgeschützt und benötigt dafür ein Supabase-Projekt (Anmeldung, Datenbank, Dokumentenspeicher). In diesem Build sind keine Verbindungsdaten hinterlegt – deshalb ist die App hier bewusst nicht nutzbar.</p>
      <ol className="mt-6 list-decimal space-y-2 pl-5 text-[13px]">
        <li>Supabase-Projekt erstellen und <code className="num">supabase/migrations/0001_init.sql</code> ausführen.</li>
        <li>Unter Authentication → Users den eigenen Benutzer mit Passwort anlegen.</li>
        <li>Im GitHub-Repository die Variablen <code className="num">NEXT_PUBLIC_SUPABASE_URL</code> und <code className="num">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> setzen und das Deployment neu starten.</li>
      </ol>
      <p className="mt-6 text-[13px] text-muted">Die vollständige Anleitung steht in der README des Repositorys. Für die lokale Entwicklung ohne Backend: <code className="num">NEXT_PUBLIC_DEMO_MODE=true npm run dev</code>.</p>
    </main>
  );
}

function Login() {
  const t = useT();
  const [email, setEmail] = useState(""), [password, setPassword] = useState("");
  const [mode, setMode] = useState<"in" | "up" | "reset">("in");
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ text: string; error?: boolean } | undefined>();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true); setMsg(undefined);
    const redirectTo = window.location.origin + window.location.pathname;
    const res = mode === "in" ? await supabase.auth.signInWithPassword({ email, password })
      : mode === "up" ? await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } })
      : await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    setBusy(false);
    if (res.error) setMsg({ text: res.error.message === "Invalid login credentials" ? "E-Mail oder Passwort ist falsch." : res.error.message, error: true });
    else if (mode === "up") setMsg({ text: "Konto erstellt. Bitte bestätige die E-Mail, falls dein Projekt das verlangt." });
    else if (mode === "reset") setMsg({ text: "Falls ein Konto existiert, wurde eine E-Mail zum Zurücksetzen gesendet." });
  };
  return (
    <main className="grid min-h-dvh place-items-center px-6">
      <div className="w-full max-w-[340px]">
        <Brand />
        <h1 className="mt-8 text-2xl font-semibold">{mode === "in" ? t("Anmelden") : mode === "up" ? t("Konto erstellen") : "Passwort zurücksetzen"}</h1>
        <p className="mt-1 text-[13px] text-muted">Privater Zugang. Ohne Anmeldung sind keine Daten abrufbar.</p>
        <form onSubmit={submit} className="mt-6 space-y-3">
          <label className="block"><span className="label">{t("E-Mail")}</span><input className="input !h-10" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          {mode !== "reset" && <label className="block"><span className="label">{t("Passwort")}</span><input className="input !h-10" type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} /></label>}
          {msg && <p role="alert" className={`text-[13px] ${msg.error ? "text-danger" : "text-muted"}`}>{msg.text}</p>}
          <button className="btn btn-primary btn-lg w-full" disabled={busy}>{busy ? "Bitte warten …" : mode === "in" ? t("Anmelden") : mode === "up" ? t("Konto erstellen") : "Link senden"}</button>
        </form>
        {GOOGLE_LOGIN && mode === "in" && (
          <button className="btn btn-lg mt-3 w-full" onClick={() => supabase?.auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin + window.location.pathname } })}>{t("Mit Google anmelden")}</button>
        )}
        <div className="mt-5 flex justify-between text-[13px] text-muted">
          {mode === "in" ? <button className="hover:text-text cursor-pointer" onClick={() => setMode("reset")}>Passwort vergessen?</button> : <button className="hover:text-text cursor-pointer" onClick={() => setMode("in")}>Zur Anmeldung</button>}
          {ALLOW_SIGNUP && mode === "in" && <button className="hover:text-text cursor-pointer" onClick={() => setMode("up")}>{t("Konto erstellen")}</button>}
        </div>
      </div>
    </main>
  );
}

function NotificationBell() {
  const t = useT();
  const list = useStore((s) => s.notifications), update = useStore((s) => s.update), open = useStore((s) => s.open);
  const [show, setShow] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const unread = list.filter((n) => !n.readAt).length;
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setShow(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);
  const markAll = () => update("notifications", (l) => l.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
  return (
    <div className="relative" ref={ref}>
      <button className="btn btn-icon btn-ghost relative" aria-label={`${t("Benachrichtigungen")}${unread ? ` (${unread} ungelesen)` : ""}`} onClick={() => setShow(!show)}>
        <Bell size={16} />{unread > 0 && <span className="num absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-semibold text-on-accent">{unread}</span>}
      </button>
      {show && (
        <div className="anim-rise absolute right-0 top-10 z-40 w-[340px] max-w-[calc(100vw-24px)] rounded-card border border-border bg-surface shadow-float">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="text-[13px] font-semibold">{t("Benachrichtigungen")}</span>
            <span className="flex gap-1">
              {unread > 0 && <button className="btn btn-ghost !h-7 !text-xs" onClick={markAll}>Alle gelesen</button>}
              {list.length > 0 && <button className="btn btn-ghost !h-7 !text-xs" onClick={() => update("notifications", [])}>Leeren</button>}
            </span>
          </div>
          <div className="scroll-thin max-h-96 overflow-y-auto">
            {list.length === 0 && <p className="px-4 py-8 text-center text-[13px] text-muted">Noch keine Benachrichtigungen. Sie entstehen, wenn eine Suche neue passende Stellen findet.</p>}
            {list.slice(0, 40).map((n) => (
              <button key={n.id} className="flex w-full gap-2.5 border-b border-border px-3 py-2.5 text-left last:border-0 hover:bg-surface-2/60 cursor-pointer"
                onClick={() => { update("notifications", (l) => l.map((x) => x.id === n.id ? { ...x, readAt: x.readAt ?? new Date().toISOString() } : x)); if (n.jobId) open(n.jobId); setShow(false); }}>
                <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-accent"}`} />
                <span className="min-w-0"><span className="block text-[13px] font-medium leading-snug">{n.title}</span><span className="block truncate text-xs text-muted">{n.body} · {fmtAgo(n.createdAt)}</span></span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ThemeToggle() {
  const theme = useStore((s) => s.settings.theme), update = useStore((s) => s.update);
  const isDark = typeof document !== "undefined" && document.documentElement.dataset.theme === "dark";
  return (
    <button className="btn btn-icon btn-ghost" aria-label={isDark ? "Helles Design" : "Dunkles Design"} title={`Design: ${theme === "system" ? "System" : theme === "dark" ? "Dunkel" : "Hell"}`}
      onClick={() => update("settings", (s) => ({ ...s, theme: isDark ? "light" : "dark" }))}>{isDark ? <Sun size={16} /> : <Moon size={16} />}</button>
  );
}

function SearchStatus() {
  const t = useT();
  const searching = useStore((s) => s.searching), run = useStore((s) => s.runSearch), last = useStore((s) => s.settings.lastSearchAt);
  const count = useStore((s) => s.jobs.filter((j) => j.status === "active" && !j.isSample).length);
  return (
    <div className="rounded-card border border-border bg-surface p-3">
      <p className="text-xs text-muted"><span className="num text-text font-medium">{count}</span> aktive {t("Stellen")}{last ? ` · geprüft ${fmtAgo(last)}` : ""}</p>
      <button className="btn mt-2 w-full" onClick={() => run()} disabled={searching}><RefreshCw size={13} className={searching ? "animate-spin" : ""} />{searching ? t("Suche läuft …") : t("Jetzt suchen")}</button>
    </div>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const t = useT();
  const path = usePathname();
  const email = useStore((s) => s.userEmail), repoMode = useStore((s) => s.repo?.mode), saved = useStore((s) => Object.values(s.interactions).filter((i) => i.saved).length);
  const apps = useStore((s) => s.applications.length);
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href.replace(/\/$/, "")));
  return (
    <div className="flex h-full flex-col gap-4 p-3">
      <div className="px-2 pt-2"><Brand /></div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto scroll-thin" aria-label="Hauptnavigation">
        {NAV.map((n, i) => (
          <div key={n.href}>
            {(i === 4 || i === 8) && <div className="my-2 border-t border-border" />}
            <Link href={n.href} onClick={onNavigate} aria-current={active(n.href) ? "page" : undefined}
              className={`flex h-8 items-center gap-2.5 rounded-ctl px-2 text-[13px] transition-colors duration-150 ${active(n.href) ? "bg-surface-2 font-medium text-text" : "text-muted hover:bg-surface-2/60 hover:text-text"}`}>
              <n.icon size={15} strokeWidth={active(n.href) ? 2.2 : 1.8} /><span className="flex-1">{t(n.label)}</span>
              {n.href === "/gespeichert/" && saved > 0 && <span className="num text-xs text-faint">{saved}</span>}
              {n.href === "/bewerbungen/" && apps > 0 && <span className="num text-xs text-faint">{apps}</span>}
            </Link>
          </div>
        ))}
      </nav>
      <SearchStatus />
      <div className="flex items-center gap-2 px-1 pb-1 text-xs text-muted">
        <span className="min-w-0 flex-1 truncate" title={email}>{repoMode === "local" ? "Lokaler Entwicklungsmodus" : email}</span>
        {repoMode === "supabase" && <button className="btn btn-icon btn-ghost !h-7 !w-7" aria-label={t("Abmelden")} title={t("Abmelden")} onClick={() => supabase?.auth.signOut()}><LogOut size={14} /></button>}
      </div>
    </div>
  );
}

function Toasts() {
  const toasts = useStore((s) => s.toasts), dismiss = useStore((s) => s.dismissToast);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} role="status" className={`anim-rise pointer-events-auto flex max-w-md items-center gap-3 rounded-ctl px-3.5 py-2.5 text-[13px] shadow-float ${t.kind === "error" ? "bg-danger text-white" : "bg-text text-bg"}`}>
          {t.text}<button aria-label="Schliessen" className="opacity-70 hover:opacity-100 cursor-pointer" onClick={() => dismiss(t.id)}><X size={14} /></button>
        </div>
      ))}
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const t = useT();
  const path = usePathname();
  const [drawer, setDrawer] = useState(false);
  const filtersOpen = useStore((s) => s.filtersOpen), setFiltersOpen = useStore((s) => s.setFiltersOpen);
  const repoMode = useStore((s) => s.repo?.mode);
  const frequency = useStore((s) => s.settings.frequency), runSearch = useStore((s) => s.runSearch);
  // Hintergrundsuche, solange die App geöffnet ist (serverseitig übernimmt der geplante Ingest).
  useEffect(() => {
    if (frequency === "manual") return;
    const ms = { "6h": 6, daily: 24, weekly: 168 }[frequency] * 36e5;
    const id = setInterval(() => { const last = useStore.getState().settings.lastSearchAt; if (!last || Date.now() - new Date(last).getTime() > ms) void runSearch({ silent: true }); }, 10 * 60e3);
    return () => clearInterval(id);
  }, [frequency, runSearch]);
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href.replace(/\/$/, "")));
  return (
    <div className="flex h-dvh overflow-hidden">
      <aside className="hidden w-[232px] shrink-0 border-r border-border bg-bg md:block">{<Sidebar />}</aside>
      <div className="flex min-w-0 flex-1 flex-col">
        {repoMode === "local" && <div className="border-b border-border bg-surface-2 px-4 md:pr-28 py-1.5 text-center text-xs text-muted">Lokaler Entwicklungsmodus ohne Anmeldung – Daten liegen nur in diesem Browser. {DEMO_MODE ? "Nicht für die Veröffentlichung gedacht." : ""}</div>}
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-3 md:hidden">
          <button className="btn btn-icon btn-ghost" aria-label="Menü öffnen" onClick={() => setDrawer(true)}><Menu size={18} /></button>
          <span className="flex-1"><Brand /></span>
          <NotificationBell /><ThemeToggle />
        </header>
        <div className="absolute right-4 top-3 z-30 hidden items-center gap-1 md:flex"><NotificationBell /><ThemeToggle /></div>
        <main className="min-h-0 flex-1 overflow-y-auto pb-16 md:pb-0">{children}</main>
        <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Mobile Navigation">
          {MOBILE.map((n) => (
            <Link key={n.href} href={n.href} className={`flex h-14 flex-col items-center justify-center gap-0.5 text-[10px] ${active(n.href) ? "text-text font-medium" : "text-muted"}`}>
              <n.icon size={19} strokeWidth={active(n.href) ? 2.2 : 1.7} />{t(n.label === "Jobkarte" ? "Karte" : n.label === "Jobsuche" ? "Suche" : n.label === "Meine Bewerbungen" ? "Bewerbungen" : n.label)}
            </Link>
          ))}
          <button className="flex h-14 flex-col items-center justify-center gap-0.5 text-[10px] text-muted" onClick={() => setDrawer(true)}><Menu size={19} strokeWidth={1.7} />{t("Mehr")}</button>
        </nav>
      </div>
      {drawer && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/30" onClick={() => setDrawer(false)} />
          <div className="anim-slide absolute inset-y-0 left-0 w-[270px] bg-bg shadow-float"><Sidebar onNavigate={() => setDrawer(false)} /></div>
        </div>
      )}
      <Sheet open={filtersOpen} onClose={() => setFiltersOpen(false)} label={t("Filter")}>
        <div className="flex items-center justify-between border-b border-border px-4 py-3"><h2 className="text-sm font-semibold">{t("Filter")}</h2><button className="btn btn-icon btn-ghost" aria-label="Schliessen" onClick={() => setFiltersOpen(false)}><X size={16} /></button></div>
        <div className="scroll-thin flex-1 overflow-y-auto"><FilterPanel /></div>
      </Sheet>
      <JobDetail />
      <Toasts />
    </div>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(HAS_BACKEND ? undefined : null);
  const ready = useStore((s) => s.ready), init = useStore((s) => s.init), reset = useStore((s) => s.reset), onboarded = useStore((s) => s.settings.onboarded);
  const [error, setError] = useState<string | undefined>();
  const router = useRouter(), path = usePathname();
  useApplyTheme();

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession((prev) => (prev?.user.id === s?.user.id && prev?.access_token === s?.access_token ? prev : s)));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  useEffect(() => {
    if (session === undefined) return;
    const repo = makeRepo(session);
    if (!repo) { reset(); return; }
    init(repo, session?.user.email).catch((e) => setError(e?.message ?? String(e)));
  }, [userId, session === undefined]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (ready && !onboarded && !path.startsWith("/onboarding")) router.replace("/onboarding/");
  }, [ready, onboarded, path, router]);

  if (!HAS_BACKEND && !DEMO_MODE) return <Setup />;
  if (session === undefined) return <div className="grid h-dvh place-items-center"><div className="skeleton h-2 w-40" /></div>;
  if (HAS_BACKEND && !session) return <Login />;
  if (error) return (
    <main className="mx-auto max-w-xl px-6 py-20"><h1 className="text-xl font-semibold">Daten konnten nicht geladen werden</h1>
      <p className="mt-2 text-[13px] text-muted">{error}</p><p className="mt-2 text-[13px] text-muted">Prüfe, ob die Datenbank-Migration ausgeführt wurde (siehe README).</p>
      <button className="btn mt-4" onClick={() => supabase?.auth.signOut()}>Abmelden</button></main>
  );
  if (!ready) return <div className="grid h-dvh place-items-center"><div className="skeleton h-2 w-40" /></div>;
  if (path.startsWith("/onboarding")) return <>{children}<Toasts /></>;
  if (!onboarded) return null;
  return <Shell>{children}</Shell>;
}
