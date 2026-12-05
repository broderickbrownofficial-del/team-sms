"use client";

/** Thin banner shown in the GitHub Pages preview: mock data only. */
export function PreviewBanner() {
  if (process.env.NEXT_PUBLIC_PREVIEW_PAGES !== "1") return null;
  return (
    <div
      role="note"
      className="fixed inset-x-0 top-0 z-[90] flex h-7 items-center justify-center bg-charcoal px-4 text-center text-[11px] font-medium tracking-wide text-white/90"
    >
      Preview — test data only, nothing is sent
    </div>
  );
}
