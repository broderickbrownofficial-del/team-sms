"use client";

import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
/** "Reset preview data" — clears the localStorage snapshot and reloads (pages mode only). */
export function ResetPreviewItem() {
  const [pages, setPages] = useState(false);
  useEffect(() => {
    setPages(process.env.NEXT_PUBLIC_PREVIEW_PAGES === "1");
  }, []);
  if (!pages) return null;
  return (
    <button
      type="button"
      onClick={() => {
        try {
          window.localStorage.clear();
        } catch {
          /* ignore */
        }
        window.location.href = "/login";
      }}
      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] text-warning hover:bg-cloud-grey"
    >
      <RotateCcw size={15} strokeWidth={1.7} /> Reset preview data
    </button>
  );
}
