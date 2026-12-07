"use client";

import { useCallback, useEffect, useState } from "react";
import { Clock, ShieldAlert, Archive, Tag, FolderInput, ScrollText } from "lucide-react";
import type { AutoActionLogEntry, AutoActionRule, AutoActionType, ContactList } from "@sms/shared";
import { ApiError, getApiClient } from "@/lib/api/client";
import { getClient } from "@/lib/api/client";
import { Button } from "@sms/ui";
import { Input } from "@sms/ui";
import { Select } from "@sms/ui";
import { Toggle } from "@sms/ui";
import { useToast } from "@sms/ui";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

interface Hours {
  open: string;
  close: string;
}

export function AutoActionsView() {
  const toast = useToast();
  const [rules, setRules] = useState<AutoActionRule[]>([]);
  const [log, setLog] = useState<AutoActionLogEntry[]>([]);
  const [lists, setLists] = useState<ContactList[]>([]);
  const [expanded, setExpanded] = useState<AutoActionType | null>(null);

  const load = useCallback(() => {
    getClient("settings").listAutoActions().then(setRules).catch(() => {});
    getClient("settings").listAutoActionLog().then(setLog).catch(() => {});
    getClient("settings").listLists().then(setLists).catch(() => {});
  }, []);

  useEffect(load, [load]);

  function save(rule: AutoActionRule, patch: { enabled?: boolean; config?: Record<string, unknown> }, note: string) {
    getClient("settings")
      .updateAutoAction(rule.type, patch)
      .then(() => {
        toast("success", note);
        load();
      })
      .catch((e) => toast("error", e instanceof ApiError ? e.message : "Could not save."));
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-bubble border border-border-1 bg-panel">
        <header className="flex h-12 items-center justify-between border-b border-border-1 px-4">
          <h1 className="text-[15px] font-semibold">Auto actions</h1>
          <span className="text-[12px] text-text-muted">STOP, UNSUBSCRIBE, CANCEL, END and QUIT are always on and cannot be switched off.</span>
        </header>

        <div className="flex flex-col divide-y divide-[var(--border-2)]">
          {rules.map((rule) => (
            <div key={rule.type} className="p-4">
              <div className="flex items-center gap-3">
                <span className="text-text-secondary">{RULE_ICONS[rule.type] ?? <ScrollText size={16} />}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium">{rule.label}</p>
                  <p className="text-[12px] text-text-muted">{RULE_DESCRIPTIONS[rule.type]}</p>
                </div>
                <Toggle
                  checked={rule.enabled}
                  onChange={(enabled) => save(rule, { enabled }, `${rule.label} ${enabled ? "enabled" : "disabled"}.`)}
                />
              </div>

              {/* Per-rule config */}
              {rule.enabled && rule.type === "AFTER_HOURS_REPLY" ? (
                <AfterHoursConfig
                  rule={rule}
                  onSave={(config, note) => save(rule, { config }, note)}
                />
              ) : null}
              {rule.enabled && rule.type === "BLOCK_ON_KEYWORD" ? (
                <KeywordConfig rule={rule} onSave={(config, note) => save(rule, { config }, note)} />
              ) : null}
              {rule.enabled && rule.type === "MOVE_ON_REPLY" ? (
                <MoveConfig rule={rule} lists={lists} onSave={(config, note) => save(rule, { config }, note)} />
              ) : null}

              {/* Last fired */}
              <div className="mt-3">
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 text-[12px] text-text-secondary hover:text-charcoal"
                  onClick={() => setExpanded(expanded === rule.type ? null : rule.type)}
                >
                  <ScrollText size={13} /> Last fired ({log.filter((l) => l.type === rule.type).length})
                </button>
                {(expanded === rule.type || log.some((l) => l.type === rule.type && Date.now() - new Date(l.at).getTime() < 60_000)) ? (
                  <div className="mt-2 flex flex-col gap-1 rounded-bubble border border-border-1 p-2.5">
                    {log.filter((l) => l.type === rule.type).slice(0, 5).map((l) => (
                      <p key={l.id} className="text-[12px] text-text-secondary">
                        <span className="font-mono text-[11px] text-text-muted">{new Date(l.at).toLocaleString()}</span> — {l.detail}
                      </p>
                    ))}
                    {log.filter((l) => l.type === rule.type).length === 0 ? (
                      <p className="text-[12px] text-text-muted">Never fired yet.</p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

const RULE_ICONS: Partial<Record<AutoActionType, React.ReactNode>> = {
  AFTER_HOURS_REPLY: <Clock size={16} />,
  AUTO_ARCHIVE_ON_OPTOUT: <Archive size={16} />,
  BLOCK_ON_ERROR: <ShieldAlert size={16} />,
  BLOCK_ON_KEYWORD: <Tag size={16} />,
  MOVE_ON_REPLY: <FolderInput size={16} />,
};

const RULE_DESCRIPTIONS: Partial<Record<AutoActionType, string>> = {
  AFTER_HOURS_REPLY: "Replies with a set message outside business hours.",
  AUTO_ARCHIVE_ON_OPTOUT: "Archives the conversation as soon as a contact opts out.",
  BLOCK_ON_ERROR: "Blocks a number after a permanent send error (e.g. landline, invalid).",
  BLOCK_ON_KEYWORD: "Blocks a contact who replies with one of the chosen words.",
  MOVE_ON_REPLY: "Moves the contact to another list when they reply.",
};

function AfterHoursConfig({ rule, onSave }: { rule: AutoActionRule; onSave: (config: Record<string, unknown>, note: string) => void }) {
  const hours = (rule.config.hours as Record<string, Hours | null>) ?? {};
  const message = (rule.config.message as string) ?? "";

  return (
    <div className="mt-3 flex flex-col gap-2 rounded-bubble border border-border-1 p-3">
      <p className="font-mono text-[11px] tracking-wide text-text-muted uppercase">Business hours per weekday</p>
      {DAYS.map((day) => {
        const h = hours[day] ?? null;
        return (
          <div key={day} className="flex items-center gap-2 text-[13px]">
            <span className="w-10 text-text-secondary">{day}</span>
            {h ? (
              <>
                <Input type="time" value={h.open} onChange={(e) => onSave({ hours: { ...hours, [day]: { ...h, open: e.target.value } } }, `${day} hours updated.`)} className="w-28 text-[13px]" />
                <span className="text-text-muted">–</span>
                <Input type="time" value={h.close} onChange={(e) => onSave({ hours: { ...hours, [day]: { ...h, close: e.target.value } } }, `${day} hours updated.`)} className="w-28 text-[13px]" />
                <Button variant="ghost" size="sm" onClick={() => onSave({ hours: { ...hours, [day]: null } }, `${day} set to closed.`)}>Closed</Button>
              </>
            ) : (
              <>
                <span className="text-[12px] text-text-muted">closed</span>
                <Button variant="ghost" size="sm" onClick={() => onSave({ hours: { ...hours, [day]: { open: "09:00", close: "17:00" } } }, `${day} set to 9 am–5 pm.`)}>Set hours</Button>
              </>
            )}
          </div>
        );
      })}
      <label className="mt-1 flex flex-col gap-1 text-[13px] text-text-secondary">
        Away message
        <Input value={message} onChange={(e) => onSave({ message: e.target.value }, "Away message updated.")} />
      </label>
    </div>
  );
}

function KeywordConfig({ rule, onSave }: { rule: AutoActionRule; onSave: (config: Record<string, unknown>, note: string) => void }) {
  const [keywords, setKeywords] = useState(((rule.config.keywords as string[]) ?? []).join(", "));
  const saved = ((rule.config.keywords as string[]) ?? []).join(", ");
  return (
    <div className="mt-3 flex items-end gap-2 rounded-bubble border border-border-1 p-3">
      <label className="flex-1 text-[13px] text-text-secondary">
        Block when a reply contains (comma-separated, case-insensitive)
        <Input value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="unsubscribe, remove me" className="text-[13px]" />
      </label>
      <Button
        variant="primary"
        size="sm"
        disabled={keywords === saved}
        onClick={() => onSave({ keywords: keywords.split(",").map((k) => k.trim()).filter(Boolean) }, "Keywords saved.")}
      >
        Save keywords
      </Button>
    </div>
  );
}

function MoveConfig({ rule, lists, onSave }: { rule: AutoActionRule; lists: ContactList[]; onSave: (config: Record<string, unknown>, note: string) => void }) {
  const target = (rule.config.targetListId as string | null) ?? "";
  return (
    <div className="mt-3 rounded-bubble border border-border-1 p-3">
      <label className="flex items-center gap-2 text-[13px] text-text-secondary">
        When they reply, move to
        <Select value={target} onChange={(e) => onSave({ targetListId: e.target.value }, "Move-on-reply target updated.")} className="w-56 text-[13px]">
          <option value="" disabled>Choose a list…</option>
          {lists.map((l) => (
            <option key={l.id} value={l.id}>{l.name}</option>
          ))}
        </Select>
      </label>
    </div>
  );
}
