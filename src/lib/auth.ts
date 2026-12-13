// Shared team login used to gate the member-only pages (scouting, telemetry,
// practice). This is a CLIENT-SIDE convenience: the password ships in the
// bundle, so it keeps casual visitors out and tags scouting entries with a
// name, but it is not hard security. Shared scouting data is further guarded by
// Supabase Row Level Security.

export const TEAM_PASSWORD = "go8381";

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
