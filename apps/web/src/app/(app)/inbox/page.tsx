import { Inbox } from "lucide-react";
import { PlaceholderPage } from "@/components/shell/placeholder-page";

export default function InboxPage() {
  return (
    <PlaceholderPage
      icon={Inbox}
      title="Inbox"
      description="Three columns: conversation list, message thread and the contact panel (Profile, Notes, Follow-ups, History). Live updates, assignment and search arrive in build step 6."
    />
  );
}
