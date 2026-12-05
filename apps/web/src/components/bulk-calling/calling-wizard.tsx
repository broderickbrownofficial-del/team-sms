"use client";

import { useRef, useState } from "react";
import { Clock, FileAudio, History, ListChecks, Upload } from "lucide-react";
import { Badge } from "@sms/ui";
import { Button } from "@sms/ui";
import { Input } from "@sms/ui";
import { Select } from "@sms/ui";
import { useToast } from "@sms/ui";

const COUNTRIES = [
  { id: "+1", label: "US / Canada (+1)" },
  { id: "+44", label: "United Kingdom (+44)" },
  { id: "+61", label: "Australia (+61)" },
  { id: "+49", label: "Germany (+49)" },
];

const TIMEZONES = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "UTC",
];

/** Bulk calling wizard — UI only; placing the calls comes later (F9). */
export function BulkCallingWizard() {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [audio, setAudio] = useState<{ name: string; size: number } | null>(null);
  const [recipients, setRecipients] = useState<{ source: "csv" | "list"; label: string } | null>(null);
  const [duplicates, setDuplicates] = useState(false);
  const [headers, setHeaders] = useState(true);
  const [country, setCountry] = useState("+1");
  const [when, setWhen] = useState<"now" | "later">("now");
  const [scheduleAt, setScheduleAt] = useState("");
  const [timezone, setTimezone] = useState(TIMEZONES[0]);
  const [historyOpen, setHistoryOpen] = useState(false);

  function pickAudio(f: File | undefined) {
    if (!f) return;
    const ok = /\.(aiff?|mp3|wav)$/i.test(f.name);
    if (!ok) {
      toast("error", "Audio must be an aiff, mp3 or wav file.");
      return;
    }
    if (f.size > 100 * 1024 * 1024) {
      toast("error", "Audio files can be up to 100 MB.");
      return;
    }
    setAudio({ name: f.name, size: f.size });
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center gap-3">
        <h1 className="text-[17px] font-semibold">Bulk calling</h1>
        <Button
          variant={historyOpen ? "secondary" : "ghost"}
          size="sm"
          onClick={() => setHistoryOpen((v) => !v)}
        >
          <History size={13} /> History
        </Button>
        <Badge variant="warning">coming later</Badge>
      </header>

      {historyOpen ? (
        <section className="rounded-bubble border border-border-1 bg-panel p-4">
          <h2 className="mb-2 text-[13px] font-semibold">Calling history</h2>
          <p className="text-[13px] text-text-muted">
            Calling jobs will be listed here once bulk calling ships. The messaging campaign history lives under
            Bulk messaging.
          </p>
        </section>
      ) : (
        <section className="rounded-bubble border border-border-1 bg-panel p-4">
          <h2 className="mb-3 text-[13px] font-semibold">New call job</h2>
          <div className="flex max-w-xl flex-col gap-4">
            <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
              Job name
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Friday rate announcement"
                aria-label="Job name"
              />
            </label>

            <div className="flex flex-col gap-1 text-[13px] text-text-secondary">
              Audio file
              <span className="text-[12px] text-text-muted">aiff, mp3 or wav — up to 100 MB</span>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  pickAudio(e.dataTransfer.files?.[0]);
                }}
                className="flex h-24 flex-col items-center justify-center gap-1.5 rounded-card border border-dashed border-border-1 text-center hover:bg-cloud-grey"
                aria-label="Upload audio file"
              >
                <FileAudio size={18} className="text-text-muted" />
                {audio ? (
                  <span className="text-[13px] text-charcoal">
                    {audio.name} <span className="text-text-muted">({Math.round(audio.size / 1024)} KB)</span>
                  </span>
                ) : (
                  <>
                    <span className="text-[13px] text-blue-strong">Drop files here or browse files</span>
                    <span className="text-[11px] text-text-muted">Best practices for audio recordings</span>
                  </>
                )}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".aiff,.aif,.mp3,.wav"
                className="hidden"
                onChange={(e) => pickAudio(e.target.files?.[0])}
              />
            </div>

            <div className="flex flex-col gap-1 text-[13px] text-text-secondary">
              Recipients
              <span className="text-[12px] text-text-muted">
                Upload CSV/Excel or use a contact list — max 100,000 rows
              </span>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => listRef.current?.click()}>
                  <Upload size={13} /> Upload CSV/Excel
                </Button>
                <input
                  ref={listRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setRecipients({ source: "csv", label: f.name });
                  }}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setRecipients({ source: "list", label: "Contact list" })}
                >
                  <ListChecks size={13} /> Use contact list
                </Button>
              </div>
              {recipients ? (
                <span className="text-[12px] text-charcoal">
                  {recipients.label} <button type="button" className="text-blue-strong hover:underline" onClick={() => setRecipients(null)}>remove</button>
                </span>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5 text-[13px] text-text-secondary">
              <label className="flex items-center gap-2">
                {/* When unchecked, the call is executed only once per phone number. */}
                <input type="checkbox" checked={!duplicates} onChange={(e) => setDuplicates(!e.target.checked)} />
                Duplicates allowed
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={headers} onChange={(e) => setHeaders(e.target.checked)} />
                The file&apos;s first record doesn&apos;t have column headers.
              </label>
            </div>

            <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
              To country code
              <Select value={country} onChange={(e) => setCountry(e.target.value)} className="w-64 text-[13px]">
                {COUNTRIES.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </Select>
            </label>

            <div className="flex flex-col gap-1.5 text-[13px] text-text-secondary">
              Execute
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5">
                  <input type="radio" name="when" checked={when === "now"} onChange={() => setWhen("now")} />
                  Execute now
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="radio" name="when" checked={when === "later"} onChange={() => setWhen("later")} />
                  <Clock size={13} /> Schedule
                </label>
              </div>
              {when === "later" ? (
                <div className="flex items-center gap-2">
                  <Input type="datetime-local" value={scheduleAt} onChange={(e) => setScheduleAt(e.target.value)} className="w-56 text-[13px]" aria-label="Schedule at" />
                  <Select value={timezone} onChange={(e) => setTimezone(e.target.value)} className="w-56 text-[13px]" aria-label="Timezone">
                    {TIMEZONES.map((tz) => (
                      <option key={tz} value={tz}>{tz}</option>
                    ))}
                  </Select>
                </div>
              ) : null}
            </div>

            <div>
              <Button
                variant="primary"
                onClick={() => toast("info", "Bulk calling is coming later — this screen is the UI only.")}
              >
                Place calls
              </Button>
              <span className="ml-3 text-[12px] text-text-muted">
                Actual calling ships after SMS is stable — nothing is sent from this preview.
              </span>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
