"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Input } from "./input";
import { Button } from "./button";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  sortable?: boolean;
  align?: "left" | "right";
  /** Plain value used for sorting and filtering when provided. */
  value?: (row: T) => string | number | null;
  render?: (row: T) => ReactNode;
  /** Hide from the rendered table (still used for filtering/sorting). */
  hide?: boolean;
}

export interface DataTableProps<T> {
  columns: Array<DataTableColumn<T>>;
  rows: T[];
  rowKey: (row: T) => string;
  pageSize?: number;
  /** Additional controls rendered next to the filter box. */
  toolbar?: ReactNode;
  emptyMessage?: string;
  /** Row checkboxes; selection survives paging and is reported by key. */
  selectable?: boolean;
  selected?: Set<string>;
  onSelectedChange?: (next: Set<string>) => void;
  /** Filter input under Name-style columns. */
  columnFilters?: boolean;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  pageSize = 10,
  toolbar,
  emptyMessage = "Nothing here yet.",
  selectable = false,
  selected,
  onSelectedChange,
  columnFilters = false,
}: DataTableProps<T>) {
  const [query, setQuery] = useState("");
  const [colFilters, setColFilters] = useState<Record<string, string>>({});
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(0);

  const filtered = useMemo(() => {
    let out = rows;
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      out = out.filter((row) =>
        columns.some((col) => (col.value?.(row) ?? "").toString().toLowerCase().includes(q)),
      );
    }
    if (columnFilters) {
      for (const [key, needle] of Object.entries(colFilters)) {
        if (!needle.trim()) continue;
        const col = columns.find((c) => c.key === key);
        if (!col?.value) continue;
        out = out.filter((row) =>
          (col.value?.(row) ?? "").toString().toLowerCase().includes(needle.trim().toLowerCase()),
        );
      }
    }
    if (sortKey) {
      const col = columns.find((c) => c.key === sortKey);
      if (col?.value) {
        out = [...out].sort((a, b) => {
          const va = col.value!(a) ?? "";
          const vb = col.value!(b) ?? "";
          const cmp =
            typeof va === "number" && typeof vb === "number" ? va - vb : va.toString().localeCompare(vb.toString());
          return sortDir === "asc" ? cmp : -cmp;
        });
      }
    }
    return out;
  }, [rows, columns, query, colFilters, columnFilters, sortKey, sortDir]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pages - 1);
  const slice = filtered.slice(safePage * pageSize, safePage * pageSize + pageSize);

  const pageKeys = slice.map(rowKey);
  const allOnPageSelected = selectable && pageKeys.length > 0 && pageKeys.every((k) => selected?.has(k));
  const visibleColumns = columns.filter((c) => !c.hide);

  function toggleSort(key: string) {
    if (sortKey !== key) {
      setSortKey(key);
      setSortDir("asc");
    } else if (sortDir === "asc") {
      setSortDir("desc");
    } else {
      setSortKey(null);
    }
    setPage(0);
  }

  function selectAllOnPage(checked: boolean) {
    if (!onSelectedChange || !selected) return;
    const next = new Set(selected);
    for (const k of pageKeys) {
      if (checked) next.add(k);
      else next.delete(k);
    }
    onSelectedChange(next);
  }

  function selectRow(key: string, checked: boolean) {
    if (!onSelectedChange || !selected) return;
    const next = new Set(selected);
    if (checked) next.add(key);
    else next.delete(key);
    onSelectedChange(next);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {!columnFilters ? (
          <div className="relative w-64">
            <Search size={14} className="absolute top-2.5 left-3 text-text-muted" />
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
              placeholder="Filter rows…"
              className="pl-8"
              aria-label="Filter table"
            />
          </div>
        ) : (
          <span />
        )}
        {toolbar}
        <span className="ml-auto font-mono text-[12px] text-text-muted">
          {filtered.length} row{filtered.length === 1 ? "" : "s"}
        </span>
      </div>

      <div className="overflow-x-auto rounded-bubble border border-border-1 bg-panel">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-border-1 text-[12px] text-text-secondary">
              {selectable ? (
                <th className="w-9 px-3 py-2">
                  <input
                    type="checkbox"
                    aria-label="Select all on page"
                    className="size-4 cursor-pointer accent-blue-strong"
                    checked={allOnPageSelected}
                    onChange={(e) => selectAllOnPage(e.target.checked)}
                  />
                </th>
              ) : null}
              {visibleColumns.map((col) => (
                <th
                  key={col.key}
                  className={`px-3 py-2 font-medium ${col.align === "right" ? "text-right" : ""}`}
                >
                  {col.sortable && col.value ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      className="inline-flex items-center gap-1 hover:text-charcoal"
                    >
                      {col.header}
                      {sortKey === col.key ? (
                        sortDir === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />
                      ) : null}
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              ))}
            </tr>
            {columnFilters ? (
              <tr className="border-b border-border-1">
                {selectable ? <td className="px-3 py-1.5" /> : null}
                {visibleColumns.map((col) => (
                  <td key={col.key} className="px-3 py-1.5">
                    {col.value ? (
                      <Input
                        value={colFilters[col.key] ?? ""}
                        onChange={(e) => {
                          setColFilters((f) => ({ ...f, [col.key]: e.target.value }));
                          setPage(0);
                        }}
                        placeholder={`Filter ${col.header.toLowerCase()}…`}
                        className="h-7 text-[12px]"
                        aria-label={`Filter by ${col.header}`}
                      />
                    ) : null}
                  </td>
                ))}
              </tr>
            ) : null}
          </thead>
          <tbody>
            {slice.length === 0 ? (
              <tr>
                <td colSpan={visibleColumns.length + (selectable ? 1 : 0)} className="px-3 py-8 text-center text-text-muted">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              slice.map((row) => {
                const key = rowKey(row);
                return (
                  <tr key={key} className="border-b border-border-2 last:border-0 hover:bg-cloud-grey">
                    {selectable ? (
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          aria-label="Select row"
                          className="size-4 cursor-pointer accent-blue-strong"
                          checked={selected?.has(key) ?? false}
                          onChange={(e) => selectRow(key, e.target.checked)}
                        />
                      </td>
                    ) : null}
                    {visibleColumns.map((col) => (
                      <td key={col.key} className={`px-3 py-2 ${col.align === "right" ? "text-right" : ""}`}>
                        {col.render ? col.render(row) : ((col.value?.(row) ?? "") as ReactNode)}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-end gap-3 text-[12px] text-text-secondary">
        <span className="font-mono">
          {filtered.length === 0 ? 0 : safePage * pageSize + 1}–{Math.min(filtered.length, (safePage + 1) * pageSize)} of{" "}
          {filtered.length}
        </span>
        <Button size="sm" variant="secondary" disabled={safePage === 0} onClick={() => setPage(safePage - 1)} aria-label="Previous page">
          <ChevronLeft size={14} />
        </Button>
        <span className="font-mono">
          {safePage + 1} / {pages}
        </span>
        <Button size="sm" variant="secondary" disabled={safePage >= pages - 1} onClick={() => setPage(safePage + 1)} aria-label="Next page">
          <ChevronRight size={14} />
        </Button>
      </div>
    </div>
  );
}
