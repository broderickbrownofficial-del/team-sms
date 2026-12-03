import { ToastProvider } from "@/components/ui/toast";
import { Sidebar } from "@/components/shell/sidebar";
import { TopBar } from "@/components/shell/top-bar";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <div className="min-h-screen bg-cloud-grey">
        <Sidebar />
        <div className="pl-[84px]">
          <TopBar />
          <main className="p-6">{children}</main>
        </div>
      </div>
    </ToastProvider>
  );
}
