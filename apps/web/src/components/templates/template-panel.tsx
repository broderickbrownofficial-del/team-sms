"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import type { Contact, Template } from "@sms/shared";
import { resolveTemplate } from "@/lib/template";
import { getApiClient } from "@/lib/api/client";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TemplateFormModal } from "./template-form";

/** Templates side panel (right of Compose, later Bulk messaging). */
export function TemplatePanel({
  contact,
  onInsert,
}: {
  contact: Contact | null;
  onInsert: (filled: string) => void;
}) {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const { workspace } = useWorkspace();

  const load = () => {
    getApiClient()
      .listTemplates()
      .then(setTemplates)
      .catch(() => {});
  };
  useEffect(load, []);

  const vars = {
    first_name: contact?.firstName ?? null,
    customer_name: contact ? `${contact.firstName ?? ""} ${contact.lastName ?? ""}`.trim() : null,
    business_name: workspace?.name ?? "Team SMS",
  };

  const shown = templates.filter((t) =>
    `${t.title} ${t.body} ${t.folder ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <aside className="flex w-72 shrink-0 flex-col gap-2 rounded-bubble border border-border-1 bg-panel p-3">
      <div className="flex items-center justify-between">
        <h2 className="text-[13px] font-semibold">Templates</h2>
        <Button variant="secondary" size="sm" onClick={() => setCreating(true)}>
          <Plus size={12} /> New
        </Button>
      </div>
      <div className="relative">
        <Search size={13} className="absolute top-2.5 left-2.5 text-text-muted" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search templates…" className="h-8 pl-7 text-[13px]" />
      </div>
      <div className="flex max-h-80 min-h-0 flex-col gap-1.5 overflow-y-auto">
        {shown.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onInsert(resolveTemplate(t.body, vars))}
            className="rounded-btn border border-border-1 px-2.5 py-1.5 text-left hover:bg-cloud-grey"
          >
            <span className="block text-[12px] font-medium">{t.title}</span>
            <span className="block truncate text-[11px] text-text-muted">{t.body}</span>
          </button>
        ))}
        {shown.length === 0 ? <p className="py-4 text-center text-[12px] text-text-muted">No templates match.</p> : null}
      </div>
      <Link href="/templates" className="text-[12px] text-blue-strong hover:underline">
        Manage all templates →
      </Link>

      <TemplateFormModal
        open={creating}
        onClose={() => setCreating(false)}
        onSave={async (input) => {
          await getApiClient().createTemplate(input);
          load();
        }}
      />
    </aside>
  );
}
