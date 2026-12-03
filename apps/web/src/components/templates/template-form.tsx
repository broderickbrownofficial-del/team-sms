"use client";

import { useEffect, useState } from "react";
import type { Template } from "@sms/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";

export interface TemplateFormProps {
  open: boolean;
  initial?: Template | null;
  onClose: () => void;
  onSave: (input: { title: string; body: string; folder: string | null }) => Promise<unknown>;
}

/** Create or edit a template. Variables: {{first_name}}, fallbacks {{first_name|there}}. */
export function TemplateFormModal({ open, initial, onClose, onSave }: TemplateFormProps) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [folder, setFolder] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setTitle(initial?.title ?? "");
      setBody(initial?.body ?? "");
      setFolder(initial?.folder ?? "");
      setError("");
    }
  }, [open, initial]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? "Edit template" : "New template"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button
            variant="primary"
            disabled={busy || !title.trim() || !body.trim()}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await onSave({ title, body, folder });
                onClose();
              } catch (e) {
                setError(e instanceof Error ? e.message : "Could not save.");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Saving…" : "Save template"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
          Title
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Appointment reminder" />
        </label>
        <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
          Body
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} placeholder="Hi {{first_name|there}}, …" />
        </label>
        <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
          Folder (optional)
          <Input value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="Marketing" />
        </label>
        <p className="text-[12px] leading-relaxed text-text-muted">
          Variables in double braces: <span className="font-mono">{"{{first_name}}"}</span>,{" "}
          <span className="font-mono">{"{{CUSTOMER_NAME}}"}</span>, with fallback{" "}
          <span className="font-mono">{"{{first_name|there}}"}</span>. Free-text fields like{" "}
          <span className="font-mono">[Address]</span> are filled by the agent — messages with an
          unfilled [placeholder] cannot be sent.
        </p>
        {error ? <p className="text-[12px] text-error">{error}</p> : null}
      </div>
    </Modal>
  );
}
