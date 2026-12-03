"use client";

import { Fragment, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ToastProvider } from "@/components/ui/toast";
import { WorkspaceProvider, useWorkspace } from "@/components/shell/workspace-context";
import { MeProvider, useMe } from "@/components/shell/me-context";
import { Sidebar } from "@/components/shell/sidebar";
import { TopBar } from "@/components/shell/top-bar";

function Guard({ children }: { children: React.ReactNode }) {
  const { me, loading } = useMe();
  const router = useRouter();

  useEffect(() => {
    if (!loading && me === null) router.replace("/login");
  }, [me, loading, router]);

  if (loading || !me) return null;
  return (
    <div className="min-h-screen bg-cloud-grey">
      <Sidebar />
      <div className="pl-[84px]">
        <TopBar />
        <main className="p-6">{children}</main>
      </div>
    </div>
  );
}

/** Everything below remounts when the workspace switches. */
function WorkspaceKeyed({ children }: { children: React.ReactNode }) {
  const { workspaceId, loading: wsLoading } = useWorkspace();
  if (wsLoading || !workspaceId) return null;
  return <Fragment key={workspaceId}>{children}</Fragment>;
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <WorkspaceProvider>
        <WorkspaceKeyed>
          <MeProvider>
            <Guard>{children}</Guard>
          </MeProvider>
        </WorkspaceKeyed>
      </WorkspaceProvider>
    </ToastProvider>
  );
}
