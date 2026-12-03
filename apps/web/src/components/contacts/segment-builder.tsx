"use client";

import { useEffect, useState } from "react";
import type { ContactList, SegmentConditions } from "@sms/shared";
import { ApiError, getApiClient } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";

export function SegmentBuilder({
  open,
  lists,
  tags,
  onClose,
  onSaved,
}: {
  open: boolean;
  lists: ContactList[];
  tags: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [listId, setListId] = useState("");
  const [tag, setTag] = useState("");
  const [fieldKey, setFieldKey] = useState("");
  const [fieldValue, setFieldValue] = useState("");
  const [notMessaged, setNotMessaged] = useState("");
  const [replied, setReplied] = useState("");
  const [busy, setBusy] = useState(false);
  const [liveCount, setLiveCount] = useState<number | null>(null);

  const conditions: SegmentConditions = {
    listId: listId || null,
    tag: tag || null,
    customFieldKey: fieldKey || null,
    customFieldValue: fieldValue || null,
    notMessagedInDays: notMessaged ? Number(notMessaged) : null,
    replied: (replied || null) as SegmentConditions["replied"],
  };

  useEffect(() => {
    if (open) {
      setName("");
      setListId("");
      setTag("");
      setFieldKey("");
      setFieldValue("");
      setNotMessaged("");
      setReplied("");
      setLiveCount(null);
    }
  }, [open]);

  // Live match count while building.
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      getApiClient()
        .countSegment(conditions)
        .then(setLiveCount)
        .catch(() => setLiveCount(null));
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, listId, tag, fieldKey, fieldValue, notMessaged, replied]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New segment"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button
            variant="primary"
            disabled={busy || !name.trim()}
            onClick={async () => {
              setBusy(true);
              try {
                await getApiClient().saveSegment(name, conditions);
                toast("success", `Segment “${name.trim()}” saved.`);
                onSaved();
                onClose();
              } catch (e) {
                toast("error", e instanceof ApiError ? e.message : "Could not save.");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Saving…" : "Save segment"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
          Name
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Dump truck FL not messaged in 7 days" />
        </label>

        <CondRow label="In list">
          <Select value={listId} onChange={(e) => setListId(e.target.value)} className="flex-1 text-[13px]">
            <option value="">any list</option>
            {lists.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </Select>
        </CondRow>

        <CondRow label="Tag is">
          <Select value={tag} onChange={(e) => setTag(e.target.value)} className="flex-1 text-[13px]">
            <option value="">any tag</option>
            {tags.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </Select>
        </CondRow>

        <CondRow label="Custom field">
          <Input value={fieldKey} onChange={(e) => setFieldKey(e.target.value)} placeholder="key, e.g. state" className="w-32 text-[13px]" />
          <span className="text-text-muted">=</span>
          <Input value={fieldValue} onChange={(e) => setFieldValue(e.target.value)} placeholder="value, e.g. FL" className="flex-1 text-[13px]" />
        </CondRow>

        <CondRow label="Not messaged in (days)">
          <Input
            type="number"
            min={0}
            value={notMessaged}
            onChange={(e) => setNotMessaged(e.target.value)}
            placeholder="7"
            className="w-24 text-[13px]"
          />
        </CondRow>

        <CondRow label="Replied">
          <Select value={replied} onChange={(e) => setReplied(e.target.value)} className="flex-1 text-[13px]">
            <option value="">any</option>
            <option value="EVER">has replied</option>
            <option value="NEVER">never replied</option>
          </Select>
        </CondRow>

        <p className="rounded-btn bg-selected-row px-3 py-2 text-[13px] text-blue-strong">
          {liveCount === null ? "Counting matching contacts…" : `${liveCount} contact${liveCount === 1 ? "" : "s"} match right now.`}
        </p>
      </div>
    </Modal>
  );
}

function CondRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-40 shrink-0 text-[13px] text-text-secondary">{label}</span>
      {children}
    </div>
  );
}
