import { MessagesSquare } from "lucide-react";
import { PlaceholderPage } from "@/components/shell/placeholder-page";

export default function InternalChatPage() {
  return (
    <PlaceholderPage
      icon={MessagesSquare}
      title="Internal chat"
      description="One team-wide room, separate from customer messages, with @mentions — build step 9."
    />
  );
}
