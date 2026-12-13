// Shared team login used to gate the member-only pages (scouting, telemetry,
// practice). This is a CLIENT-SIDE convenience: the password ships in the
// bundle, so it keeps casual visitors out, but it is not hard security. Shared
// scouting data is further guarded by Supabase Row Level Security.

export const TEAM_PASSWORD = "go8381";

const AUTH_KEY = "ftc8381.auth";

/** True when this device has entered the team password. */
export function readAuthed(): boolean {
  try {
    return localStorage.getItem(AUTH_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeAuthed(authed: boolean): void {
  try {
    if (authed) localStorage.setItem(AUTH_KEY, "1");
    else localStorage.removeItem(AUTH_KEY);
  } catch {
    /* storage blocked; login still works for this session via React state */
  }
}

export function checkPassword(password: string): boolean {
  return password.trim().toLowerCase() === TEAM_PASSWORD;
}
