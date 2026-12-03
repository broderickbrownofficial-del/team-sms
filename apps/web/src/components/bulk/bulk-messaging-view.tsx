"use client";

import { useEffect, useState } from "react";
import type { ContactList, Segment, Template } from "@sms/shared";
import { getApiClient } from "@/lib/api/client";
import { Tabs } from "@/components/ui/tabs";
import { useWorkspace } from "@/components/shell/workspace-context";
import { BulkWizard } from "@/components/bulk/bulk-wizard";
import { BulkHistory } from "@/components/bulk/bulk-history";

export function BulkMessagingView() {
  const { workspace } = useWorkspace();
  const [tab, setTab] = useState("new");
  const [lists, setLists] = useState<ContactList[]>([]);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);

  useEffect(() => {
    const once = <T,>(p: Promise<T>, retry: () => Promise<T>, set: (v: T) => void) =>
      p.then(set).catch(() => retry().then(set).catch(() => {}));
    once(getApiClient().listLists(), () => getApiClient().listLists(), setLists);
    once(getApiClient().listSegments(), () => getApiClient().listSegments(), setSegments);
    once(getApiClient().listTemplates(), () => getApiClient().listTemplates(), setTemplates);
  }, []);

  return (
    <div className="flex flex-col gap-4">
      <Tabs
        tabs={[
          { id: "new", label: "New campaign" },
          { id: "history", label: "History" },
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === "new" && workspace ? (
        <BulkWizard
          workspace={workspace}
          lists={lists}
          segments={segments}
          templates={templates}
          reloadTemplates={() => getApiClient().listTemplates().then(setTemplates).catch(() => {})}
        />
      ) : null}
      {tab === "history" ? <BulkHistory /> : null}
    </div>
  );
}
