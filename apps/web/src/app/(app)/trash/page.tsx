import { Trash2 } from "lucide-react";
import { PlaceholderPage } from "@/components/shell/placeholder-page";

export default function TrashPage() {
  return (
    <PlaceholderPage
      icon={Trash2}
      title="Trash"
      description="Deleted conversations, filterable by channel and restorable — build step 6."
    />
  );
}
