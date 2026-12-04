import { redirect } from "next/navigation";

// With basePath /admin this serves app.<domain>/admin → /admin/dashboard.
export default function AdminIndex() {
  redirect("/dashboard");
}
