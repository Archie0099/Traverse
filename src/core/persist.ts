/** What survives a reload. Boards and arrays are stored in the same form as share links. */
export interface Saved {
  mode: "path" | "sort";
  theme: string;
  speed: number;
  tab: string;
  path?: string;
  sort?: string;
}

const KEY = "traverse.v1";

export function load(): Partial<Saved> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
    return raw && typeof raw === "object" ? (raw as Partial<Saved>) : {};
  } catch {
    return {}; // private browsing, blocked storage or a corrupt entry: just start fresh
  }
}

export function clear(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear if storage is blocked */
  }
}

export function save(s: Partial<Saved>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage may be full or blocked; the app works without it */
  }
}
