/**
 * Storage that never throws: sandboxed preview iframes (and privacy modes)
 * reject localStorage access — the mock degrades to in-memory instead.
 */
export const safeStorage = {
  get(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  },
  remove(key: string): void {
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};

/** Site base path ("" in dev, "/<repo>" in the static GitHub Pages build). */
export function siteBase(): string {
  return process.env.NEXT_PUBLIC_BASE_PATH ?? "";
}

/** The static-hosting 404 fallback stashes the deep path here (once). */
export function takeStashedPath(prefix: string): string | null {  try {
    const stash = window.sessionStorage.getItem("__ghp");
    if (!stash || !stash.startsWith("/")) return null;
    window.sessionStorage.removeItem("__ghp");
    if (stash === prefix || stash.startsWith(prefix.endsWith("/") ? prefix : prefix + "/")) {
      return stash;
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function stashPath(path: string): void {
  try {
    window.sessionStorage.setItem("__ghp", path);
  } catch {
    /* ignore */
  }
}
