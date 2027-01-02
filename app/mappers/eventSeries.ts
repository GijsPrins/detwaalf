import type { Enums } from "~/types/database.types";
import type { UserParticipationRow } from "~/queries/events";

export interface EventEditionViewModel {
  id: string;
  name: string;
  eventDate: string;
  participationStatus: Enums<"participation_status"> | null;
  finishTimeSeconds: number | null;
}

interface EditionRow {
  id: string;
  name: string;
  event_date: string;
}

// Another edition of an event, with what the signed-in runner did there.
export function mapEventEditions(
  editions: EditionRow[],
  participations: Pick<
    UserParticipationRow,
    "event_id" | "status" | "finish_time_seconds"
  >[],
): EventEditionViewModel[] {
  const byEventId = new Map(participations.map((item) => [item.event_id, item]));

  return editions.map((edition) => {
    const participation = byEventId.get(edition.id);
    return {
      id: edition.id,
      name: edition.name,
      eventDate: edition.event_date,
      participationStatus: participation?.status ?? null,
      finishTimeSeconds:
        participation?.status === "completed"
          ? (participation.finish_time_seconds ?? null)
          : null,
    };
  });
}
