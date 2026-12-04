"use client";

import { useEffect, useState } from "react";
import { ApiError, getApiClient } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";

const TIMEZONES = ["Asia/Karachi", "Asia/Dubai", "Europe/London", "America/New_York", "America/Chicago", "UTC"];

export default function BusinessProfilePage() {
  const toast = useToast();
  const [name, setName] = useState("");
  const [timezone, setTimezone] = useState("Asia/Karachi");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getApiClient()
      .getBusinessProfile()
      .then((p) => {
        setName(p.businessName);
        setTimezone(p.timezone);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">Business profile</h1>
      </header>
      {loading ? null : (
        <div className="flex max-w-md flex-col gap-3 p-4">
          <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
            Business name
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
            Workspace timezone
            <Select value={timezone} onChange={(e) => setTimezone(e.target.value)} className="text-[13px]">
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>{tz}</option>
              ))}
            </Select>
          </label>
          <Button
            variant="primary"
            className="self-start"
            disabled={busy || !name.trim()}
            onClick={async () => {
              setBusy(true);
              try {
                await getApiClient().updateBusinessProfile({ businessName: name.trim(), timezone });
                toast("success", "Business profile saved.");
              } catch (e) {
                toast("error", e instanceof ApiError ? e.message : "Could not save.");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      )}
    </section>
  );
}
