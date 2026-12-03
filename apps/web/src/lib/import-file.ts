import * as XLSX from "xlsx";

export interface ParsedSheet {
  /** Header cells (or generated "Column A/B/C" when the first row has none). */
  headers: string[];
  rows: string[][];
}

/** Parse CSV or XLSX entirely in the browser via sheetjs. */
export async function parseSheet(file: File, firstRowHasNoHeaders: boolean): Promise<ParsedSheet> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array", raw: false });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const aoa = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, defval: "" });
  const clean = aoa.filter((r) => r.some((cell) => String(cell).trim() !== ""));
  if (clean.length === 0) return { headers: [], rows: [] };

  const letter = (i: number) => `Column ${String.fromCharCode(65 + (i % 26))}`;
  if (firstRowHasNoHeaders) {
    const width = Math.max(...clean.map((r) => r.length));
    return { headers: Array.from({ length: width }, (_, i) => letter(i)), rows: clean.map((r) => r.map(String)) };
  }
  const [head, ...rest] = clean;
  return { headers: head.map((h) => String(h).trim() || letter(head.indexOf(h))), rows: rest.map((r) => r.map(String)) };
}

export function toCsv(rows: Array<Record<string, string | number | null>>): string {
  const headers = Object.keys(rows[0] ?? {});
  const escape = (v: string | number | null) => {
    const s = (v ?? "").toString();
    return s.includes(",") || s.includes('"') || s.includes("\n") ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return [headers.join(","), ...rows.map((r) => headers.map((h) => escape(r[h])).join(","))].join("\n");
}

export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
