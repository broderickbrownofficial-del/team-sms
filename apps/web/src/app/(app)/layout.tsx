"use client";

import { Fragment, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ToastProvider, AppEntryOverlay } from "@sms/ui";
import { PAGES_MODE, logRedirect } from "@/lib/route";
import { WorkspaceProvider, useWorkspace } from "@/components/shell/workspace-context";
import { MeProvider, useMe } from "@/components/shell/me-context";
import { Sidebar } from "@/components/shell/sidebar";
import { TopBar } from "@/components/shell/top-bar";

function Opening({ line, linkHref = "/login", linkLabel = "Sign in" }: { line: string; linkHref?: string; linkLabel?: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-sm rounded-bubble border border-border-1 bg-panel p-8 text-center">
        <div className="mx-auto mb-4 size-10 rounded-lg bg-electric-blue" />
        <p className="text-[14px]">{line}</p>
        <p className="mt-2 text-[13px] text-text-secondary">
          <Link href={linkHref} className="text-blue-strong hover:underline">{linkLabel}</Link>
        </p>
      </div>
    </main>
  );
}

/** The real app chrome — also used while the session/workspace resolve, so the
 *  prerendered HTML shows the app (never a "please wait" card). */
function Shell({ children = null, skeleton = false }: { children?: React.ReactNode; skeleton?: boolean }) {
  return (
    <div className="min-h-screen bg-cloud-grey">
      <Sidebar />
      <div className="pl-[84px]">
        <TopBar />
        <main className="p-6">
          {skeleton ? (
            <div className="space-y-4" aria-hidden>
              <div className="h-7 w-56 rounded-btn bg-border-1/50" />
              <div className="h-24 rounded-card bg-border-1/30" />
              <div className="grid grid-cols-3 gap-4">
                <div className="h-40 rounded-card bg-border-1/30" />
                <div className="h-40 rounded-card bg-border-1/30" />
                <div className="h-40 rounded-card bg-border-1/30" />
              </div>
              <div className="h-64 rounded-card bg-border-1/20" />
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}

function Guard({ children }: { children: React.ReactNode }) {
  const { me, loading } = useMe();
  const router = useRouter();

  useEffect(() => {
    if (!loading && me === null) {
      const bp = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
      if (PAGES_MODE) {
        // Pages mode: one hard navigation to the real /login/ page.
        logRedirect("signed out", `${bp}/login/`);
        window.location.replace(`${bp}/login/`);
        return;
      }
      router.replace(`${bp}/login`);
    }
  }, [me, loading, router]);

  // Never blank: the shell skeleton shows while the session resolves, and a
  // sign-in card only for genuinely signed-out visitors (redirects away).
  if (loading) return <Shell skeleton />;
  if (!me) return <Opening line="Sign in to continue." />;
  return <Shell>{children}</Shell>;
}

/** Everything below remounts when the workspace switches. */
function WorkspaceKeyed({ children }: { children: React.ReactNode }) {
  const { workspaceId } = useWorkspace();
  return <Fragment key={workspaceId ?? "boot"}>{children}</Fragment>;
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
