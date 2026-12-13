// Shared team login used to gate the member-only pages (scouting, telemetry,
// practice). This is a CLIENT-SIDE convenience: the password ships in the
// bundle, so it keeps casual visitors out and tags scouting entries with a
// name, but it is not hard security. Shared scouting data is further guarded by
// Supabase Row Level Security.

export const TEAM_PASSWORD = "go8381";

/** Only these team members may sign in (matched case-insensitively). */
export const TEAM_ROSTER = [
  "Arjun Somani",
  "Zoe Sun",
  "Nakul Patnam",
  "Andy Countryman",
  "Anya Simard",
  "Ayan Chandra",
  "Brandon Lam",
  "Ella Trunnell",
  "Kalin Iyer",
  "Armaan Kapur",
  "Niam Iyer",
  "Vihaan Goyal",
] as const;

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Resolve a typed name to its canonical roster spelling, or null if the name is
 * not on the roster. Case- and extra-whitespace-insensitive.
 */
export function resolveRosterName(input: string): string | null {
  const n = norm(input);
  return TEAM_ROSTER.find((name) => norm(name) === n) ?? null;
}

const AUTH_KEY = "ftc8381.auth";

export interface Auth {
  name: string;
}

export function readAuth(): Auth | null {
  try {
    const raw = localStorage.getItem(AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.name === "string" && parsed.name.trim()) {
      return { name: parsed.name };
    }
    return null;
  } catch {
    return null;
  }
}

export function writeAuth(auth: Auth | null): void {
  try {
    if (auth) localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
    else localStorage.removeItem(AUTH_KEY);
  } catch {
    /* storage blocked; login still works for this session via React state */
  }
}

export function checkPassword(password: string): boolean {
  return password.trim().toLowerCase() === TEAM_PASSWORD;
}
