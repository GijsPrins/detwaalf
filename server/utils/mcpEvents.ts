import { createClient } from "@supabase/supabase-js";
import type { H3Event } from "h3";
import { PROVINCE_NAMES } from "~/constants/provinces";
import type { Database } from "~/types/database.types";
import type { EventDistance } from "~/types/events";
import { matchesEventSearch } from "~/utils/eventSearch";
import { safeHttpUrl } from "~/utils/httpUrl";
import { getSupabaseConfig } from "./contactMessageAuth";

// Every column is named on purpose: created_by must never reach MCP clients.
const EVENT_COLUMNS =
  "id, name, event_date, location, province_id, event_url, registration_url, registration_opens, registration_deadline, event_distances(distance, sort_order)";
const PAGE_SIZE = 1000;
const CACHE_SECONDS = 5 * 60;
const MAX_TEXT_LENGTH = 200;
const MAX_URL_LENGTH = 500;

export const DEFAULT_RESULTS = 20;
export const MAX_RESULTS = 50;

export type McpEventRow = {
  id: string;
  name: string;
  event_date: string;
  location: string | null;
  province_id: number;
  event_url: string | null;
  registration_url: string | null;
  registration_opens: string | null;
  registration_deadline: string | null;
  event_distances: { distance: EventDistance; sort_order: number }[];
};

export type McpEventFilters = {
  provincie?: string;
  afstand?: EventDistance;
  van?: string;
  tot?: string;
  zoekterm?: string;
  maximum?: number;
};

export async function fetchMcpEvents(
  url: string,
  key: string,
): Promise<McpEventRow[]> {
  const supabase = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const rows: McpEventRow[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("events")
      .select(EVENT_COLUMNS)
      .order("event_date")
      .order("id")
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw error;
    rows.push(...((data ?? []) as McpEventRow[]));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

// One shared copy of the list serves every call, so public traffic cannot
// turn into database load. swr is off: after a quiet period it would first
// return a list that can be days old.
const getCachedEvents = defineCachedFunction(fetchMcpEvents, {
  name: "mcp-events",
  getKey: () => "all",
  maxAge: CACHE_SECONDS,
  swr: false,
});

export async function loadMcpEvents(event: H3Event): Promise<McpEventRow[]> {
  const { url, key } = getSupabaseConfig(event);
  return getCachedEvents(url, key);
}

// The server runs in UTC; race dates are Dutch dates.
export function getDutchToday(now = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Amsterdam",
  }).format(now);
}

// Any account can add events, so this text is untrusted. Hidden and control
// characters are removed and the length is capped before an AI reads it.
export function cleanText(value: string | null): string | null {
  if (!value) return null;
  const text = value
    .replace(/\p{Cf}/gu, "")
    .replace(/[\p{Cc}\s]+/gu, " ")
    .trim();
  return [...text].slice(0, MAX_TEXT_LENGTH).join("") || null;
}

function cleanUrl(value: string | null): string | null {
  const url = safeHttpUrl(value);
  return url && url.length <= MAX_URL_LENGTH ? url : null;
}

export function toMcpEvent(row: McpEventRow, siteUrl: string) {
  return {
    id: row.id,
    naam: cleanText(row.name),
    datum: row.event_date,
    plaats: cleanText(row.location),
    provincie: PROVINCE_NAMES[row.province_id] ?? null,
    afstanden: [...row.event_distances]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(({ distance }) => distance),
    website: cleanUrl(row.event_url),
    inschrijflink: cleanUrl(row.registration_url),
    inschrijving_opent: row.registration_opens,
    inschrijving_sluit: row.registration_deadline,
    pagina: `${siteUrl.replace(/\/+$/, "")}/events/${row.id}`,
  };
}

// Expects rows in date order, as fetchMcpEvents returns them.
export function searchMcpEvents(
  rows: McpEventRow[],
  filters: McpEventFilters,
  today: string,
) {
  const van = filters.van ?? today;
  const matches = rows.filter(
    (row) =>
      row.event_date >= van &&
      (!filters.tot || row.event_date <= filters.tot) &&
      (!filters.provincie ||
        PROVINCE_NAMES[row.province_id] === filters.provincie) &&
      (!filters.afstand ||
        row.event_distances.some((d) => d.distance === filters.afstand)) &&
      (!filters.zoekterm ||
        matchesEventSearch(
          { name: row.name, location: row.location },
          filters.zoekterm,
        )),
  );

  return {
    totaal: matches.length,
    rows: matches.slice(0, filters.maximum ?? DEFAULT_RESULTS),
  };
}

export function mcpResult(data: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data) }],
    structuredContent: data,
  };
}

export function mcpError(message: string) {
  return {
    content: [{ type: "text" as const, text: message }],
    isError: true,
  };
}

// Database details stay in the server log.
export function mcpLoadError(error: unknown) {
  console.error("[mcp] Loading events failed", error);
  return mcpError(
    "De evenementen zijn nu niet beschikbaar. Probeer het later opnieuw.",
  );
}
