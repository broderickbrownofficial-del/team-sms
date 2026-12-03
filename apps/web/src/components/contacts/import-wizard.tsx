"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, FileSpreadsheet } from "lucide-react";
import type { ContactList } from "@sms/shared";
import { normalizePhone } from "@sms/shared";
import { ApiError, getApiClient, type ImportProgress } from "@/lib/api/client";
import { parseSheet, type ParsedSheet } from "@/lib/import-file";
import { COUNTRIES } from "@/lib/countries";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FileDrop } from "@/components/ui/file-drop";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";

type Mapping = "IGNORE" | "NAME" | "PHONE" | "CUSTOM";

interface Stage {
  step: "upload" | "map" | "run";
  sheet: ParsedSheet | null;
  file: File | null;
}

export function ImportWizard({
  open,
  lists,
  onClose,
  onImported,
}: {
  open: boolean;
  lists: ContactList[];
  onClose: () => void;
  onImported: () => void;
}) {
  const toast = useToast();
  const [targetListId, setTargetListId] = useState("");
  const [newListName, setNewListName] = useState("");
  const [noHeaders, setNoHeaders] = useState(false);
  const [includesCountry, setIncludesCountry] = useState(false);
  const [dial, setDial] = useState("+1");
  const [sheet, setSheet] = useState<ParsedSheet | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [mappings, setMappings] = useState<Record<number, { map: Mapping; customKey: string }>>({});
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [summary, setSummary] = useState<ImportProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const step: Stage["step"] = !sheet ? "upload" : summary ? "run" : progress ? "run" : "map";

  const headers = sheet?.headers ?? [];
  const phoneCol = useMemo(
    () => Number(Object.entries(mappings).find(([, m]) => m.map === "PHONE")?.[0] ?? -1),
    [mappings],
  );

  function reset() {
    setSheet(null);
    setFile(null);
    setMappings({});
    setProgress(null);
    setSummary(null);
    setNoHeaders(false);
    setIncludesCountry(false);
    setDial("+1");
  }

  async function pickFile(f: File | undefined) {
    if (!f) return;
    setBusy(true);
    try {
      const parsed = await parseSheet(f, noHeaders);
      if (parsed.rows.length === 0) {
        toast("error", "That file has no rows.");
        return;
      }
      setFile(f);
      setSheet(parsed);
      // sensible defaults: map columns whose header looks like name/phone
      const initial: Record<number, { map: Mapping; customKey: string }> = {};
      parsed.headers.forEach((h, i) => {
        const header = h.toLowerCase();
        if (header === "phone" || header === "phone_number" || header.includes("phone")) {
          initial[i] = { map: "PHONE", customKey: "" };
        } else if (header === "name" || header === "full_name") {
          initial[i] = { map: "NAME", customKey: "" };
        } else {
          initial[i] = { map: "IGNORE", customKey: "" };
        }
      });
      setMappings(initial);
    } catch {
      toast("error", "Could not read that file.");
    } finally {
      setBusy(false);
    }
  }

  const previewRows = useMemo(() => {
    if (!sheet || phoneCol < 0) return [];
    return sheet.rows.slice(0, 20).map((r) => {
      const rawPhone = includesCountry ? r[phoneCol] : `${dial}${r[phoneCol]}`;
      return {
        name: mappings[sheet.headers.indexOf("name")]?.map === "NAME" ? r[sheet.headers.findIndex((h) => h.toLowerCase() === "name")] : undefined,
        rawPhone: r[phoneCol],
        e164: normalizePhone(rawPhone),
      };
    });
  }, [sheet, phoneCol, dial, includesCountry, mappings]);

  async function runImport() {
    if (!sheet || phoneCol < 0) return;
    setBusy(true);
    try {
      let listId = targetListId;
      if (!listId && newListName.trim()) {
        listId = (await getApiClient().createList(newListName.trim())).id;
      }
      const rows = sheet.rows.map((r) => {
        const rawPhone = includesCountry ? r[phoneCol] : `${dial}${r[phoneCol]}`;
        const custom: Record<string, string> = {};
        let name: string | undefined;
        sheet.headers.forEach((_, i) => {
          const m = mappings[i];
          if (!m || i === phoneCol) return;
          if (m.map === "NAME") name = r[i];
          else if (m.map === "CUSTOM" && m.customKey.trim()) custom[m.customKey.trim()] = r[i];
        });
        return { name, phone: rawPhone, custom };
      });
      const result = await getApiClient().importContacts({
        listId: listId || null,
        rows,
        onProgress: setProgress,
      });
      setSummary(result);
      toast("success", "Import finished.");
      onImported();
    } catch (e) {
      toast("error", e instanceof ApiError ? e.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Import contacts" footer={null}>
      <div className="flex flex-col gap-4">
        {step === "upload" ? (
          <>
            <div className="flex flex-col gap-2 rounded-bubble border border-border-1 p-3">
              <p className="text-[13px] font-medium">1 · Target list</p>
              <Select value={targetListId} onChange={(e) => setTargetListId(e.target.value)} className="text-[13px]">
                <option value="">No list (just All contacts)</option>
                {lists.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </Select>
              <Input value={newListName} onChange={(e) => setNewListName(e.target.value)} placeholder="…or create a new list" className="text-[13px]" />
            </div>
            <div className="flex flex-col gap-2">
              <FileDrop
                accept=".csv,.xlsx,.xls"
                hint="CSV or Excel, parsed in your browser"
                onFile={(f) => {
                  void pickFile(f);
                }}
              />
              <div className="flex flex-wrap gap-4">
                <Checkbox
                  label="First row has no headers"
                  checked={noHeaders}
                  onChange={(e) => {
                    setNoHeaders(e.target.checked);
                    if (file) void pickFile(file);
                  }}
                />
              </div>
            </div>
          </>
        ) : null}

        {step === "map" && sheet ? (
          <>
            <p className="flex items-center gap-1.5 text-[13px]">
              <FileSpreadsheet size={14} className="text-blue-strong" />
              {file?.name} — {sheet.rows.length} rows · 2 · Map columns
            </p>
            <div className="flex flex-wrap gap-4">
              <Checkbox label="First row has no headers" checked={noHeaders} onChange={(e) => { setNoHeaders(e.target.checked); void pickFile(file!); }} />
              <Checkbox label="Numbers already include country code" checked={includesCountry} onChange={(e) => setIncludesCountry(e.target.checked)} />
            </div>
            {!includesCountry ? (
              <label className="w-48 text-[13px] text-text-secondary">
                Country code
                <Select value={dial} onChange={(e) => setDial(e.target.value)} className="text-[13px]">
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.dial}>{c.name} ({c.dial})</option>
                  ))}
                </Select>
              </label>
            ) : null}

            <div className="flex flex-col gap-1.5">
              {headers.map((h, i) => (
                <div key={`${h}-${i}`} className="flex items-center gap-2">
                  <span className="w-28 truncate text-[12px] text-text-muted">{h}</span>
                  <Select
                    value={mappings[i]?.map ?? "IGNORE"}
                    onChange={(e) =>
                      setMappings((m) => ({ ...m, [i]: { map: e.target.value as Mapping, customKey: m[i]?.customKey ?? "" } }))
                    }
                    className="w-40 text-[13px]"
                  >
                    <option value="IGNORE">Ignore</option>
                    <option value="NAME">Name</option>
                    <option value="PHONE">Phone number</option>
                    <option value="CUSTOM">Custom field…</option>
                  </Select>
                  {mappings[i]?.map === "CUSTOM" ? (
                    <Input
                      value={mappings[i]?.customKey ?? ""}
                      onChange={(e) => setMappings((m) => ({ ...m, [i]: { map: "CUSTOM", customKey: e.target.value } }))}
                      placeholder="field name, e.g. state"
                      className="w-40 text-[13px]"
                    />
                  ) : null}
                </div>
              ))}
            </div>

            {phoneCol < 0 ? (
              <p className="flex items-center gap-1.5 text-[12px] text-warning">
                <AlertTriangle size={13} /> Map a phone number column to continue.
              </p>
            ) : null}

            <div className="flex items-center justify-end gap-2">
              <Button variant="ghost" onClick={reset}>Back</Button>
              <Button variant="primary" disabled={phoneCol < 0} onClick={() => setProgress({ processed: 0, total: 0, added: 0, duplicates: 0, invalid: 0, optedOut: 0 })}>
                Preview import
              </Button>
            </div>
          </>
        ) : null}

        {step === "run" && sheet && !summary ? (
          <>
            <p className="text-[13px]">
              Preview of the first {previewRows.length} rows (of {sheet.rows.length}):
            </p>
            <div className="max-h-64 overflow-y-auto rounded-bubble border border-border-1">
              <table className="w-full text-left text-[12px]">
                <thead>
                  <tr className="border-b border-border-1 text-text-secondary">
                    <th className="px-2.5 py-1.5 font-medium">Name</th>
                    <th className="px-2.5 py-1.5 font-medium">Raw</th>
                    <th className="px-2.5 py-1.5 font-medium">E.164</th>
                    <th className="px-2.5 py-1.5 font-medium">Valid</th>
                  </tr>
                </thead>
                <tbody>
                  {previewRows.map((r, i) => (
                    <tr key={i} className="border-b border-border-2 last:border-0">
                      <td className="px-2.5 py-1">{r.name ?? "—"}</td>
                      <td className="px-2.5 py-1 font-mono">{r.rawPhone}</td>
                      <td className="px-2.5 py-1 font-mono">{r.e164 ?? "—"}</td>
                      <td className="px-2.5 py-1">{r.e164 ? <CheckCircle2 size={13} className="text-blue-strong" /> : <AlertTriangle size={13} className="text-error" />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {progress && progress.total > 0 ? (
              <div className="flex flex-col gap-2">
                <div className="h-2 w-full overflow-hidden rounded-full bg-border-2">
                  <div
                    className="h-full rounded-full bg-blue-strong transition-[width]"
                    style={{ width: `${Math.round((progress.processed / progress.total) * 100)}%` }}
                  />
                </div>
                <p className="font-mono text-[12px] text-text-secondary">
                  {progress.processed}/{progress.total} · added {progress.added} · duplicates {progress.duplicates} · invalid {progress.invalid} · opted-out {progress.optedOut}
                </p>
              </div>
            ) : null}

            <div className="flex items-center justify-end gap-2">
              <Button variant="ghost" onClick={reset}>Back</Button>
              <Button variant="primary" disabled={busy} onClick={runImport}>
                {busy ? "Importing…" : `Import ${sheet.rows.length} contacts`}
              </Button>
            </div>
          </>
        ) : null}

        {step === "run" && summary ? (
          <div className="flex flex-col gap-3">
            <p className="flex items-center gap-1.5 text-[14px] font-medium text-blue-strong">
              <CheckCircle2 size={16} /> Import complete
            </p>
            <div className="grid grid-cols-2 gap-2 text-[13px]">
              <SummaryRow label="Added" value={summary.added} />
              <SummaryRow label="Duplicates skipped" value={summary.duplicates} />
              <SummaryRow label="Invalid numbers" value={summary.invalid} />
              <SummaryRow label="Already opted-out" value={summary.optedOut} />
              <SummaryRow label="Total processed" value={summary.processed} />
            </div>
            <Button variant="primary" onClick={() => { reset(); onClose(); }} className="self-end">
              Done
            </Button>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

function SummaryRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between rounded-btn bg-cloud-grey px-3 py-2">
      <span className="text-text-secondary">{label}</span>
      <span className="font-mono">{value}</span>
    </div>
  );
}
