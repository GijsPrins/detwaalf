import { useMutation, useQueryClient } from "@tanstack/vue-query";
import type { Database, TablesInsert } from "~/types/database.types";
import { createEventWithDistances } from "~/queries/events";
import { createEventEdition } from "~/queries/eventSeries";
import type { EventDistanceInput } from "~/types/events";

type EventInput = Omit<TablesInsert<"events">, "created_by"> & {
  distances: EventDistanceInput[];
  // Set when the event is a new edition of an existing event.
  sourceEventId?: string | null;
};

export function useAddEvent() {
  const supabase = useSupabaseClient<Database>();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ sourceEventId, ...input }: EventInput) => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        throw new Error("User must be authenticated to add an event.");
      }

      return sourceEventId
        ? createEventEdition(supabase, sourceEventId, input)
        : createEventWithDistances(supabase, input);
    },
    onSuccess: (eventId) => {
      queryClient.invalidateQueries({ queryKey: ["events"] });
      queryClient.invalidateQueries({ queryKey: ["eventParticipations"] });
      navigateTo(`/events/${eventId}?tab=participation&created=1`);
    },
  });
}
