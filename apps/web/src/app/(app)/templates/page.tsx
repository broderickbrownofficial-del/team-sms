"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import type { Template } from "@sms/shared";
import { ApiError, getApiClient } from "@/lib/api/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable } from "@/components/ui/data-table";
import { useToast } from "@/components/ui/toast";
import { TemplateFormModal } from "@/components/templates/template-form";

export default function TemplatesPage() {
  const toast = useToast();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Template | null>(null);
  const [deleting, setDeleting] = useState<Template | null>(null);

  const load = useCallback(() => {
    getApiClient()
      .listTemplates()
      .then(setTemplates)
      .catch(() =>
        getApiClient()
          .listTemplates()
          .then(setTemplates)
          .catch(() => toast("error", "Could not load templates (mock error).")),
      );
  }, [toast]);

  useEffect(load, [load]);

  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center justify-between border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">Templates</h1>
        <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
          <Plus size={14} /> New template
        </Button>
      </header>

      <div className="p-4">
        <DataTable
          rows={templates}
          rowKey={(t) => t.id}
          pageSize={10}
          emptyMessage="No templates yet."
          columns={[
            {
              key: "title",
              header: "Title",
              sortable: true,
              value: (t) => t.title,
              render: (t) => <span className="font-medium">{t.title}</span>,
            },
            {
              key: "body",
              header: "Body",
              value: (t) => t.body,
              render: (t) => <span className="block max-w-md truncate text-[12px] text-text-secondary">{t.body}</span>,
            },
            {
              key: "folder",
              header: "Folder",
              sortable: true,
              value: (t) => t.folder ?? "",
              render: (t) => (t.folder ? <Badge variant="blue">{t.folder}</Badge> : <span className="text-text-muted">—</span>),
            },
            {
              key: "actions",
              header: "",
              align: "right",
              render: (t) => (
                <span className="flex items-center justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setEditing(t)}>Edit</Button>
                  <Button variant="ghost" size="sm" onClick={() => setDeleting(t)}>Delete</Button>
                </span>
              ),
            },
          ]}
        />
      </div>

      <TemplateFormModal
        open={creating}
        onClose={() => setCreating(false)}
        onSave={async (input) => {
          await getApiClient()
            .createTemplate(input)
            .then(() => toast("success", "Template created."))
            .then(load);
        }}
      />
      <TemplateFormModal
        open={editing !== null}
        initial={editing}
        onClose={() => setEditing(null)}
        onSave={async (input) => {
          await getApiClient()
            .updateTemplate(editing!.id, input)
            .then(() => toast("success", "Template updated."))
            .then(load);
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        title="Delete template"
        description={`Delete “${deleting?.title ?? ""}”? Compose and bulk messaging lose it immediately.`}
        confirmLabel="Delete"
        danger
        onClose={() => setDeleting(null)}
        onConfirm={() =>
          deleting &&
          getApiClient()
            .deleteTemplate(deleting.id)
            .then(() => {
              setDeleting(null);
              toast("success", "Template deleted.");
              load();
            })
            .catch((e) => toast("error", e instanceof ApiError ? e.message : "Could not delete."))
        }
      />
    </section>
  );
}
