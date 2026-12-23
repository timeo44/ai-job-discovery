"use client";

import { useState } from "react";
import { ProfileForm, PrefsForm, WeightsEditor } from "@/components/ProfileForms";
import { PageHeader } from "@/components/ui";
import { useT } from "@/lib/i18n";

export default function ProfilePage() {
  const t = useT();
  const [tab, setTab] = useState<"profile" | "prefs" | "weights">("profile");
  return (
    <div className="mx-auto max-w-[940px] px-4 py-6 md:px-8">
      <PageHeader title={t("Mein Profil")} sub="Änderungen werden automatisch gespeichert und die Match-Scores sofort neu berechnet." />
      <nav className="flex gap-5 text-[13px]" role="tablist">
        {([["profile", "Profil"], ["prefs", "Präferenzen"], ["weights", "Matching-Gewichtung"]] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`border-b-2 pb-2.5 cursor-pointer transition-colors ${tab === id ? "border-text font-medium" : "border-transparent text-muted hover:text-text"}`}>{label}</button>
        ))}
      </nav>
      {tab === "profile" && <ProfileForm />}
      {tab === "prefs" && <PrefsForm />}
      {tab === "weights" && <WeightsEditor />}
    </div>
  );
}
