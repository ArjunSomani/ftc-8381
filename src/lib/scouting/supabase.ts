/**
 * Supabase connection for the shared scouting backend.
 *
 * We talk to Supabase's REST API (PostgREST) directly with fetch, so there's no
 * extra dependency and it matches how the rest of the app fetches data. All
 * calls run from the scout's browser.
 *
 * The URL and publishable key are read from env vars when present, else fall
 * back to the committed project values. The PUBLISHABLE key is designed to be
 * public (Supabase: "can be safely shared publicly") - access is controlled by
 * Row Level Security policies on the tables, not by hiding the key - so shipping
 * it in the client bundle is expected. Never put the SECRET key here.
 */

export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://xjjfqjmykulpqrelnhjo.supabase.co";

export const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "sb_publishable_hy4S2XNqCkk4JHhqiTKX6g_4_xMoGNE";

/** True when a Supabase project is configured, so data is shared across devices. */
export function isRemote(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_KEY);
}

const REST = `${SUPABASE_URL}/rest/v1`;

function headers(extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

/** A failed Supabase request, with the PostgREST message so the UI can show it. */
export class SupabaseError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "SupabaseError";
  }
}

async function parseError(res: Response): Promise<never> {
  let detail = `${res.status} ${res.statusText}`;
  try {
    const body = await res.json();
    if (body?.message) detail = body.message;
    // RLS blocks surface as 401/403 with a telltale message; make it actionable.
    if (res.status === 401 || res.status === 403) {
      detail += " (check that Row Level Security policies allow the anon role)";
    }
  } catch {
    /* non-JSON error body */
  }
  throw new SupabaseError(detail, res.status);
}

/** GET rows from a table. `query` is a PostgREST query string (without the ?). */
export async function sbSelect<T>(table: string, query = ""): Promise<T[]> {
  const res = await fetch(`${REST}/${table}${query ? `?${query}` : ""}`, {
    headers: headers(),
    cache: "no-store",
  });
  if (!res.ok) return parseError(res);
  return (await res.json()) as T[];
}

/** INSERT a row and return the stored representation. */
export async function sbInsert<T>(table: string, row: unknown): Promise<T> {
  const res = await fetch(`${REST}/${table}`, {
    method: "POST",
    headers: headers({ Prefer: "return=representation" }),
    body: JSON.stringify(row),
  });
  if (!res.ok) return parseError(res);
  const rows = (await res.json()) as T[];
  return rows[0];
}

/** UPSERT a row (insert or merge on the primary key / onConflict column). */
export async function sbUpsert<T>(table: string, row: unknown, onConflict: string): Promise<T> {
  const res = await fetch(`${REST}/${table}?on_conflict=${onConflict}`, {
    method: "POST",
    headers: headers({ Prefer: "resolution=merge-duplicates,return=representation" }),
    body: JSON.stringify(row),
  });
  if (!res.ok) return parseError(res);
  const rows = (await res.json()) as T[];
  return rows[0];
}

/** DELETE rows matching the PostgREST filter (e.g. `id=eq.<uuid>`). */
export async function sbDelete(table: string, filter: string): Promise<void> {
  const res = await fetch(`${REST}/${table}?${filter}`, {
    method: "DELETE",
    headers: headers(),
  });
  if (!res.ok) await parseError(res);
}
