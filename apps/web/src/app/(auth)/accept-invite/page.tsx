import { Suspense } from "react";
import AcceptInviteForm from "./form";

export default function AcceptInvitePage() {
  return (
    <Suspense fallback={null}>
      <AcceptInviteForm />
    </Suspense>
  );
}
