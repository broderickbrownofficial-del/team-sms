import { User } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";

export default function MyProfilePage() {
  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">My profile</h1>
      </header>
      <EmptyState icon={User} title="Coming in a later prompt" description="Photo, display name, email, signature, sign-in type and password." />
    </section>
  );
}
