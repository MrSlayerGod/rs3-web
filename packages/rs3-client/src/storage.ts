/**
 * What this computer remembers of the client. A browser can refuse to keep anything, and what it kept can be damaged:
 * neither may stop the game.
 */
export function kept(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function keep(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch (e) { console.warn(`cannot keep ${key}:`, e); }
}
export function forget(key: string) {
  try { localStorage.removeItem(key); } catch { /* then there is nothing */ }
}

/** Numbers with what was kept for each, empty when there is nothing. */
export function keptList<T>(key: string): [number, T][] {
  try {
    const list: unknown = JSON.parse(kept(key) ?? "[]");
    return Array.isArray(list) ? list.filter((entry) => Array.isArray(entry) && typeof entry[0] === "number" && ["number", "string"].includes(typeof entry[1])) : [];
  } catch { return []; }
}
