import { Archive } from "lucide-react";
import { PlaceholderPage } from "@/components/shell/placeholder-page";

export default function ArchivePage() {
  return (
    <PlaceholderPage
      icon={Archive}
      title="Archive"
      description="Conversations marked done. A new reply can return them to the inbox (Preferences setting) — build step 6."
    />
  );
}
