import type { Database, Json } from "~/types/database.types";
import type { EventWriteInput } from "~/queries/events";
import type { EditionDismissal, EventSeriesMember } from "~/utils/eventEditions";

type Client = ReturnType<typeof useSupabaseClient<Database>>;

// The series tables and functions are not in the generated types until
// database.types.ts is regenerated after the event_series migration; the
// casts below can go then.
type UntypedTable = keyof Database["public"]["Tables"];
type UntypedFunction = keyof Database["public"]["Functions"];

export async function fetchEventSeriesMembers(
  supabase: Client,
): Promise<EventSeriesMember[]> {
  const { data, error } = await supabase
    .from("event_series_members" as unknown as UntypedTable)
    .select("event_id, series_id");

  if (error) throw error;
  return (data ?? []) as unknown as EventSeriesMember[];
}

export async function fetchEditionDismissals(
  supabase: Client,
): Promise<EditionDismissal[]> {
  const { data, error } = await supabase
    .from("event_edition_dismissals" as unknown as UntypedTable)
    .select("event_id, other_event_id");

  if (error) throw error;
  return (data ?? []) as unknown as EditionDismissal[];
}

export async function createEventEdition(
  supabase: Client,
  sourceEventId: string,
  event: EventWriteInput,
): Promise<string> {
  const { distances, ...eventData } = event;
  const { data, error } = await supabase.rpc(
    "create_event_edition" as unknown as UntypedFunction,
    {
      p_source_event_id: sourceEventId,
      p_name: eventData.name,
      p_event_date: eventData.event_date,
      p_province_id: eventData.province_id,
      p_location: eventData.location ?? null,
      p_event_url: eventData.event_url ?? null,
      p_registration_url: eventData.registration_url ?? null,
      p_registration_opens: eventData.registration_opens ?? null,
      p_registration_deadline: eventData.registration_deadline ?? null,
      p_distances: distances.map(({ distance }) => ({ distance })) as Json,
    } as never,
  );

  if (error) throw error;
  if (!data) throw new Error("create_event_edition returned no id");
  return data as unknown as string;
}

export async function linkEvents(supabase: Client, eventIds: string[]): Promise<void> {
  const { error } = await supabase.rpc(
    "link_events" as unknown as UntypedFunction,
    { p_event_ids: eventIds } as never,
  );
  if (error) throw error;
}

export async function unlinkEvent(supabase: Client, eventId: string): Promise<void> {
  const { error } = await supabase.rpc(
    "unlink_event" as unknown as UntypedFunction,
    { p_event_id: eventId } as never,
  );
  if (error) throw error;
}

export async function dismissEditionSuggestion(
  supabase: Client,
  eventIds: string[],
  otherEventIds: string[],
): Promise<void> {
  const { error } = await supabase.rpc(
    "dismiss_event_edition_suggestion" as unknown as UntypedFunction,
    { p_event_ids: eventIds, p_other_event_ids: otherEventIds } as never,
  );
  if (error) throw error;
}
