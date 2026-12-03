"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ToastProvider } from "@/components/ui/toast";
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

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <MeProvider>
        <Guard>{children}</Guard>
      </MeProvider>
    </ToastProvider>
  );
}
