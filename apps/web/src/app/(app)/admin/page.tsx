import { ChartColumn } from "lucide-react";
import { PlaceholderPage } from "@/components/shell/placeholder-page";

export default function AdminPage() {
  return (
    <PlaceholderPage
      icon={ChartColumn}
      title="Admin"
      description="Owner/Admin only. Totals, messages per day, failure reasons, numbers and team tables, recent opt-outs — build step 10."
    />
  );
}
