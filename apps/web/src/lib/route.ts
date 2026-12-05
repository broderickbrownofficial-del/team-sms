"use client";

import { useEffect, useState } from "react";

/**
 * Pages mode (GitHub Pages export): every route is ONE real prerendered HTML
 * file and ids travel in the QUERY STRING — /inbox/?c=<id> — so there are no
 * deep path 404s, no redirect stubs and no interstitial loops.
 * The normal app keeps path ids: /inbox/<id>.
 */
export const PAGES_MODE = process.env.NEXT_PUBLIC_PREVIEW_PAGES === "1";

export function readRouteId(key: string, pathParam: string | string[] | undefined): string | null {
  if (PAGES_MODE) {
    if (typeof window === "undefined") return null;
    return new URLSearchParams(window.location.search).get(key);
  }
  const v = Array.isArray(pathParam) ? pathParam[0] : pathParam;
  return v || null;
}

/** Sync the id into the URL without navigation (refresh + back/forward work). */
export function writeRouteId(
  key: string,
  id: string | null,
  pathWithBase: string,
  mode: "push" | "replace" = "push",
): void {
  if (typeof window === "undefined") return;
  let url: string;
  if (PAGES_MODE) {
    // Same document — only the query string changes (no reload, no 404s).
    url = id ? `${pathWithBase}/?${key}=${encodeURIComponent(id)}` : `${pathWithBase}/`;
  } else {
    url = id ? `${pathWithBase}/${id}` : pathWithBase;
  }
  history[mode === "push" ? "pushState" : "replaceState"](null, "", url);
}

/** Debug log (pages mode only) for every redirect with its reason. */
export function logRedirect(reason: string, dest: string): void {
  if (PAGES_MODE) console.debug(`[pages] redirect: ${reason} → ${dest}`);
}

/** Read the id from the URL, staying current with back/forward in pages mode. */
export function useRouteId(key: string, pathParam: string | string[] | undefined): string | null {
  const [id, setId] = useState(() => readRouteId(key, pathParam));
  useEffect(() => {
    const update = () => setId(readRouteId(key, pathParam));
    update();
    if (!PAGES_MODE) return;
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, [key, pathParam]);
  return id;
}
