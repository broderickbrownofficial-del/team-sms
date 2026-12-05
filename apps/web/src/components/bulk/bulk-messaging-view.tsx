"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import type { ContactList, Segment, Template } from "@sms/shared";
import { getApiClient, takeStashedPath, siteBase as sb } from "@/lib/api/client";
import { Tabs } from "@sms/ui";
import { useWorkspace } from "@/components/shell/workspace-context";
import { BulkWizard } from "@/components/bulk/bulk-wizard";
import { BulkHistory } from "@/components/bulk/bulk-history";
import { CampaignDetail } from "@/components/bulk/campaign-detail";

export function BulkMessagingView() {
  const params = useParams();
  const routeId = Array.isArray(params?.id) ? params.id[0] : (params?.id as string | undefined);
  const { workspace } = useWorkspace();
  const [tab, setTab] = useState("new");
  const [lists, setLists] = useState<ContactList[]>([]);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [detailId, setDetailId] = useState<string | null>(routeId ?? null);

  useEffect(() => {
    getApiClient().listLists().then(setLists).catch(() => {});
    getApiClient().listSegments().then(setSegments).catch(() => {});
    getApiClient().listTemplates().then(setTemplates).catch(() => {});
  }, []);

  // Static-hosting deep links: the 404 stub stashes /bulk/<id> — render the
  // detail in place (never router-navigate to an un-prerendered URL).
  useEffect(() => {
    if (routeId) {
      setDetailId(routeId);
      return;
    }
    const stash = takeStashedPath("/bulk/");
    if (stash) {
      const id = stash.split("/")[2];
      if (id) {
        setDetailId(id);
        const siteBase = sb();
        window.history.replaceState(null, "", `${siteBase}/bulk/${id}/`);
      }
    }
  }, [routeId]);

  if (detailId) {
    return (
      <CampaignDetail
        id={detailId}
        onBack={() => {
          setDetailId(null);
          const siteBase = sb();
          window.history.replaceState(null, "", `${siteBase}/bulk/`);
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
          reloadTemplates={() => getApiClient().listTemplates().then(setTemplates).catch(() => {})}
        />
      ) : null}
      {tab === "history" ? (
        <BulkHistory
          onOpen={(id) => {
            setDetailId(id);
            const siteBase = sb();
            window.history.pushState(null, "", `${siteBase}/bulk/${id}/`);
          }}
        />
      ) : null}
    </div>
  );
}
