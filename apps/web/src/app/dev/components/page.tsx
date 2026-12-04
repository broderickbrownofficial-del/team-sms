"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Archive,
  Inbox,
  Settings,
  Users,
} from "lucide-react";
import {
  Avatar,
  Badge,
  Button,
  Checkbox,
  DataTable,
  Drawer,
  EmptyState,
  FileDrop,
  IconButton,
  Input,
  Kbd,
  Modal,
  Select,
  StatusText,
  Tabs,
  Textarea,
  Toggle,
  useToast,
} from "@sms/ui";
import type { MessageStatus } from "@sms/shared";
import { getApiClient } from "@/lib/api/client";
import type { Contact } from "@sms/shared";
import { useEffect } from "react";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-bubble border border-border-1 bg-panel p-4">
      <h2 className="mb-3 font-mono text-[12px] tracking-wide text-text-muted uppercase">{title}</h2>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </section>
  );
}

export default function ComponentsPage() {
  const toast = useToast();
  const [tab, setTab] = useState("write");
  const [toggle, setToggle] = useState(true);
  const [drawer, setDrawer] = useState(false);
  const [modal, setModal] = useState(false);
  const [contacts, setContacts] = useState<Contact[]>([]);

  useEffect(() => {
    getApiClient()
      .listContacts()
      .then((r) => setContacts(r.items.slice(0, 25)))
      .catch(() => {});
  }, []);

  const statuses: MessageStatus[] = ["QUEUED", "SENT", "DELIVERED", "UNDELIVERED", "FAILED", "RECEIVED"];

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4 p-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-[17px] font-semibold">Component gallery</h1>
          <p className="text-[13px] text-text-secondary">Design “Focus” — every shared component and its states.</p>
        </div>
        <Link href="/inbox" className="text-[13px] text-blue-strong underline-offset-2 hover:underline">
          ← Back to app
        </Link>
      </header>

      <Section title="Button">
        <Button variant="primary">Primary</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="danger">Danger</Button>
        <Button variant="primary" size="sm">Small</Button>
        <Button variant="primary" disabled>Disabled</Button>
      </Section>

      <Section title="IconButton">
        <IconButton label="Archive"><Archive size={16} /></IconButton>
        <IconButton label="Inbox" active><Inbox size={16} /></IconButton>
        <IconButton label="Settings"><Settings size={16} /></IconButton>
      </Section>

      <Section title="Inputs">
        <div className="flex w-full flex-col gap-3">
          <Input placeholder="Text input" />
          <Input placeholder="With a value" defaultValue="Hello" />
          <Textarea placeholder="Textarea — message body…" />
          <Select defaultValue="">
            <option value="" disabled>Choose a channel…</option>
            <option>SMS (with Twilio)</option>
            <option>MR. Official Marketing #2</option>
          </Select>
          <Checkbox label="Auto archive" defaultChecked />
          <Checkbox label="Duplicates allowed" />
          <Toggle checked={toggle} onChange={setToggle} label="Block bulk & API messages" />
        </div>
      </Section>

      <Section title="Badge & StatusText">
        <Badge>neutral</Badge>
        <Badge variant="blue">blue</Badge>
        <Badge variant="warning" mono>30006</Badge>
        <Badge variant="error">error</Badge>
        <Badge variant="dark" mono>+1 555 555 0100</Badge>
        <span className="w-full" />
        {statuses.map((s) => (
          <StatusText key={s} status={s} />
        ))}
      </Section>

      <Section title="Avatar & Kbd">
        <Avatar name="Mike Owner" />
        <Avatar name="Sara Ahmed" size="sm" dot />
        <Avatar name="Dan Kowalski" size="lg" />
        <span className="inline-flex items-center gap-1 text-[13px] text-text-secondary">
          Send message <Kbd>Ctrl</Kbd> <Kbd>↵</Kbd>
        </span>
      </Section>

      <Section title="Tabs">
        <div className="w-full">
          <Tabs
            tabs={[
              { id: "write", label: "Write" },
              { id: "preview", label: "Preview" },
              { id: "scheduled", label: "Scheduled" },
            ]}
            active={tab}
            onChange={setTab}
          />
          <p className="mt-3 text-[13px] text-text-muted">Tab “{tab}” selected.</p>
        </div>
      </Section>

      <Section title="DataTable (sort · filter · paging)">
        <div className="w-full">
          <DataTable
            rows={contacts}
            rowKey={(c) => c.id}
            pageSize={8}
            columns={[
              { key: "name", header: "Name", sortable: true, value: (c) => `${c.firstName} ${c.lastName}`.trim(), render: (c) => `${c.firstName} ${c.lastName}`.trim() || "—" },
              { key: "phone", header: "Phone", sortable: true, value: (c) => c.phone, render: (c) => <span className="font-mono">{c.phone}</span> },
              { key: "optedout", header: "Opted out", sortable: true, value: (c) => (c.optedOut ? "yes" : "no"), render: (c) => (c.optedOut ? <Badge variant="error">opted out</Badge> : <Badge variant="blue">ok</Badge>) },
              { key: "lists", header: "Lists", align: "right", sortable: true, value: (c) => c.listIds.length },
            ]}
          />
        </div>
      </Section>

      <Section title="FileDrop">
        <div className="w-full">
          <FileDrop accept=".csv,.xlsx,.xls" hint="CSV or Excel, up to 20 MB" onFile={() => toast("success", "File accepted (mock validation)")} />
        </div>
      </Section>

      <Section title="Overlays & feedback">
        <Button variant="secondary" onClick={() => setDrawer(true)}>Open drawer</Button>
        <Button variant="secondary" onClick={() => setModal(true)}>Open modal</Button>
        <Button variant="secondary" onClick={() => toast("info", "Heads-up from the mock client.")}>Toast info</Button>
        <Button variant="secondary" onClick={() => toast("error", "Simulated network error (mock).")}>Toast error</Button>
      </Section>

      <Section title="EmptyState">
        <div className="w-full rounded-bubble border border-border-1">
          <EmptyState
            icon={Users}
            title="No contacts found"
            description="Try a different filter, or import a list from CSV/Excel."
            action={<Button variant="primary">Import contacts</Button>}
          />
        </div>
      </Section>

      <Drawer open={drawer} onClose={() => setDrawer(false)} title="Details">
        <p className="text-[13px] text-text-secondary">
          The details drawer opens from the right (shortcut <Kbd>I</Kbd>). Contact context, consent and
          history will live here.
        </p>
      </Drawer>

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title="Confirm bulk send"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModal(false)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                setModal(false);
                toast("success", "Bulk job queued (mock).");
              }}
            >
              Send now
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-text-secondary">
          4,350 recipients · 2,912 segments · est. $26.21. Quiet hours exclude 0 contacts.
        </p>
      </Modal>
    </div>
  );
}
