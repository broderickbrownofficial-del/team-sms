import { PhoneCall } from "lucide-react";
import { PlaceholderPage } from "@/components/shell/placeholder-page";

export default function BulkCallingPage() {
  return (
    <PlaceholderPage
      icon={PhoneCall}
      title="Bulk calling"
      description="Out of the first release (consent + cost). The form will mirror bulk messaging once SMS is stable."
    />
  );
}
