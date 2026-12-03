import { Zap } from "lucide-react";
import { PlaceholderPage } from "@/components/shell/placeholder-page";

export default function AutoActionsPage() {
  return (
    <PlaceholderPage
      icon={Zap}
      title="Auto actions"
      description="Rules that run without an agent: after-hours reply, archive on opt-out, block on error/keyword. STOP-type opt-outs are always on — build step 9."
    />
  );
}
