"use client";

import { Fragment, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ToastProvider, AppEntryOverlay } from "@sms/ui";
import { WorkspaceProvider, useWorkspace } from "@/components/shell/workspace-context";
import { MeProvider, useMe } from "@/components/shell/me-context";
import { Sidebar } from "@/components/shell/sidebar";
import { TopBar } from "@/components/shell/top-bar";

function Opening({ line }: { line: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-sm rounded-bubble border border-border-1 bg-panel p-8 text-center">
        <div className="mx-auto mb-4 size-10 rounded-lg bg-electric-blue" />
        <p className="text-[14px]">{line}</p>
        <p className="mt-2 text-[13px] text-text-secondary">
          Not signed in? <Link href="/login" className="text-blue-strong hover:underline">Sign in</Link> — the 6-digit
          code shows in a blue banner on the sign-in page (mock email).
        </p>
      </div>
    </main>
  );
}

function Guard({ children }: { children: React.ReactNode }) {
  const { me, loading } = useMe();
  const router = useRouter();

  useEffect(() => {
    if (!loading && me === null) {
      const bp = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
      router.replace(`${bp}/login`);
    }
  }, [me, loading, router]);

  // Never blank: every state shows a visible card, even before hydration.
  if (loading) return <Opening line="Opening the workspace…" />;
  if (!me) return <Opening line="Sign in to continue." />;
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
  if (wsLoading || !workspaceId) return <Opening line="Opening the workspace…" />;
  return <Fragment key={workspaceId}>{children}</Fragment>;
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <AppEntryOverlay />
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
