"use client";

import { useEffect, useState } from "react";
import type { ContactList, Segment, Template } from "@sms/shared";
import { getClient, siteBase as sb } from "@/lib/api/client";
import { useRouteId, writeRouteId } from "@/lib/route";
import { Tabs } from "@sms/ui";
import { useWorkspace } from "@/components/shell/workspace-context";
import { BulkWizard } from "@/components/bulk/bulk-wizard";
import { BulkHistory } from "@/components/bulk/bulk-history";
import { CampaignDetail } from "@/components/bulk/campaign-detail";

export function BulkMessagingView() {
  // Pages mode: /bulk/?j=<id> — normal app: /bulk/<id>.
  const routeId = useRouteId("j", undefined);
  const { workspace } = useWorkspace();
  const [tab, setTab] = useState("new");
  const [lists, setLists] = useState<ContactList[]>([]);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [detailId, setDetailId] = useState<string | null>(routeId ?? null);

  useEffect(() => {
    getClient("bulk").listLists().then(setLists).catch(() => {});
    getClient("bulk").listSegments().then(setSegments).catch(() => {});
    getClient("bulk").listTemplates().then(setTemplates).catch(() => {});
  }, []);

  // The URL stays addressable (refresh + back/forward work).
  useEffect(() => {
    setDetailId(routeId ?? null);
  }, [routeId]);

  if (detailId) {
    return (
      <CampaignDetail
        id={detailId}
        onBack={() => {
          setDetailId(null);
          writeRouteId("j", null, `${sb()}/bulk`, "replace");
        }}
      />
    );
  }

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
          onCreated={(id) => setDetailId(id)}
          reloadTemplates={() => getClient("bulk").listTemplates().then(setTemplates).catch(() => {})}
        />
      ) : null}
      {tab === "history" ? (
        <BulkHistory
          onOpen={(id) => {
            setDetailId(id);
            writeRouteId("j", id, `${sb()}/bulk`);
          }}
        />
      ) : null}
    </div>
  );
}
