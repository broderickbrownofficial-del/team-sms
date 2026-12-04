"use client";

import { useEffect, useState } from "react";
import type { Preferences } from "@sms/shared";
import { ApiError, getApiClient } from "@/lib/api/client";
import { useMotionPrefs } from "@sms/ui";
import { Checkbox } from "@sms/ui";
import { Input } from "@sms/ui";
import { Select } from "@sms/ui";
import { Button } from "@sms/ui";
import { useToast } from "@sms/ui";

export default function PreferencesPage() {
  const toast = useToast();
  const { toggle: reduceAnims, setToggle: setReduceAnims } = useMotionPrefs();
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [tags, setTags] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getApiClient()
      .getPreferences()
      .then((p) => {
        setPrefs(p);
        setTags(p.defaultFollowUpTags.join(", "));
      })
      .catch(() => {});
  }, []);

  if (!prefs) return null;

  function update(patch: Partial<Preferences>) {
    setPrefs((p) => (p ? { ...p, ...patch } : p));
  }

  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">Preferences</h1>
      </header>

      <div className="flex max-w-lg flex-col gap-3 p-4">
        <Checkbox
          label="Reduce animations (turns off page transitions, reveals and count-ups)"
          checked={reduceAnims}
          onChange={(e) => setReduceAnims(e.target.checked)}
        />
        <Checkbox label="Send with Enter (Ctrl+Enter always works)" checked={prefs.sendOnEnter} onChange={(e) => update({ sendOnEnter: e.target.checked })} />
        <Checkbox label="Auto-archive a conversation after I reply" checked={prefs.autoArchiveAfterReply} onChange={(e) => update({ autoArchiveAfterReply: e.target.checked })} />
        <Checkbox label="Return an archived conversation to the inbox on new activity" checked={prefs.returnArchivedToInbox} onChange={(e) => update({ returnArchivedToInbox: e.target.checked })} />
        <Checkbox
          label={
            <span>
              Auto-enable translation on bulk and compose{" "}
              <span className="text-[11px] text-text-muted">(translation itself arrives later)</span>
            </span>
          }
          checked={prefs.autoTranslate}
          onChange={(e) => update({ autoTranslate: e.target.checked })}
        />

        <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
          Contact panel default tab
          <Select value={prefs.contactPanelDefaultTab} onChange={(e) => update({ contactPanelDefaultTab: e.target.value as Preferences["contactPanelDefaultTab"] })} className="text-[13px]">
            <option>Profile</option>
            <option>Notes</option>
            <option>Follow-ups</option>
          </Select>
        </label>
        <Checkbox label="Open the new follow-up form by default" checked={prefs.openFollowUpFormByDefault} onChange={(e) => update({ openFollowUpFormByDefault: e.target.checked })} />
        <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
          Default follow-up tags (comma-separated)
          <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="call back, quote" className="text-[13px]" />
        </label>

        <Button
          variant="primary"
          className="self-start"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const saved = await getApiClient().updatePreferences({
                ...prefs,
                defaultFollowUpTags: tags.split(",").map((t) => t.trim()).filter(Boolean),
              });
              setPrefs(saved);
              toast("success", "Preferences saved.");
            } catch (e) {
              toast("error", e instanceof ApiError ? e.message : "Could not save.");
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Saving…" : "Save preferences"}
        </Button>
      </div>
    </section>
  );
}
