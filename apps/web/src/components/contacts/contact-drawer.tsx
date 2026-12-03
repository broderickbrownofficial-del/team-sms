"use client";

import { useEffect, useState } from "react";
import type { Contact, ContactList } from "@sms/shared";
import { ApiError, getApiClient } from "@/lib/api/client";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import { useToast } from "@/components/ui/toast";

const CONSENT_SOURCES = ["IMPORT", "INBOUND_TEXT", "WEB_FORM", "MANUAL", "API"] as const;

export function ContactDrawer({
  open,
  contact,
  lists,
  onClose,
  onSaved,
}: {
  open: boolean;
  contact: Contact | null;
  lists: ContactList[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [tags, setTags] = useState("");
  const [blocked, setBlocked] = useState(false);
  const [customFields, setCustomFields] = useState<Array<{ key: string; value: string }>>([]);
  const [consentSource, setConsentSource] = useState<string>("MANUAL");
  const [consentDate, setConsentDate] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (contact && open) {
      setFirstName(contact.firstName ?? "");
      setLastName(contact.lastName ?? "");
      setTags(contact.tags.join(", "));
      setBlocked(contact.blocked);
      setCustomFields(Object.entries(contact.customFields).map(([key, value]) => ({ key, value })));
      setConsentSource(contact.consentSource ?? "MANUAL");
      setConsentDate(contact.consentAt ? contact.consentAt.slice(0, 10) : "");
    }
  }, [contact, open]);

  const memberOf = lists.filter((l) => contact?.listIds.includes(l.id));

  return (
    <Drawer open={open} onClose={onClose} title="Edit contact" width={400}>
      {!contact ? (
        <p className="text-[13px] text-text-muted">Select a contact.</p>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <Avatar name={`${firstName} ${lastName}`.trim() || contact.phone} size="lg" />
            <div>
              <p className="font-mono text-[13px]">{contact.phone}</p>
              {contact.optedOut ? (
                <Badge variant="error">opted out — {contact.optOutKeyword ?? "STOP"}</Badge>
              ) : (
                <span className="text-[12px] text-text-muted">can be messaged</span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
              First name
              <Input value={firstName} onChange={(e) => setFirstName(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
              Last name
              <Input value={lastName} onChange={(e) => setLastName(e.target.value)} />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
            Tags (comma-separated)
            <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="dump truck, vip" />
          </label>

          <div className="rounded-bubble border border-border-1 p-3">
            <Toggle checked={blocked} onChange={setBlocked} label="Block bulk & API messages" />
            <p className="mt-1 text-[11px] text-text-muted">Our choice, reversible.</p>
          </div>

          <div className="flex flex-col gap-2">
            <p className="font-mono text-[11px] tracking-wide text-text-muted uppercase">Extra fields</p>
            {customFields.map((f, i) => (
              <div key={i} className="flex gap-2">
                <Input
                  value={f.key}
                  onChange={(e) => setCustomFields((fs) => fs.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))}
                  placeholder="field"
                  className="w-28 text-[13px]"
                />
                <Input
                  value={f.value}
                  onChange={(e) => setCustomFields((fs) => fs.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))}
                  placeholder="value"
                  className="flex-1 text-[13px]"
                />
                <Button variant="ghost" size="sm" onClick={() => setCustomFields((fs) => fs.filter((_, j) => j !== i))}>
                  ✕
                </Button>
              </div>
            ))}
            <Button variant="secondary" size="sm" className="self-start" onClick={() => setCustomFields((fs) => [...fs, { key: "", value: "" }])}>
              Add field
            </Button>
          </div>

          <div className="rounded-bubble border border-border-1 p-3">
            <p className="mb-2 font-mono text-[11px] tracking-wide text-text-muted uppercase">Consent record</p>
            <div className="flex flex-col gap-2">
              <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
                Source
                <Select value={consentSource} onChange={(e) => setConsentSource(e.target.value)} className="text-[13px]">
                  {CONSENT_SOURCES.map((s) => (
                    <option key={s} value={s}>{s.replace("_", " ").toLowerCase()}</option>
                  ))}
                </Select>
              </label>
              <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
                Date
                <Input type="date" value={consentDate} onChange={(e) => setConsentDate(e.target.value)} className="text-[13px]" />
              </label>
            </div>
          </div>

          <div className="text-[13px] text-text-secondary">
            In lists:{" "}
            {memberOf.length ? memberOf.map((l) => <Badge key={l.id} variant="blue">{l.name}</Badge>) : "—"}
          </div>

          <Button
            variant="primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await getApiClient().updateContact(contact.id, {
                  firstName: firstName || null,
                  lastName: lastName || null,
                  tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
                  blocked,
                  customFields: Object.fromEntries(
                    customFields.filter((f) => f.key.trim()).map((f) => [f.key.trim(), f.value]),
                  ),
                  consentSource: consentSource as (typeof CONSENT_SOURCES)[number],
                  consentAt: consentDate ? new Date(`${consentDate}T09:00:00`).toISOString() : undefined,
                });
                toast("success", "Contact saved.");
                onSaved();
                onClose();
              } catch (e) {
                toast("error", e instanceof ApiError ? e.message : "Could not save.");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Saving…" : "Save contact"}
          </Button>
        </div>
      )}
    </Drawer>
  );
}
