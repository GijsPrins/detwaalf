import { useMutation, useQueryClient } from "@tanstack/vue-query";
import type { Database } from "~/types/database.types";
import {
  dismissEditionSuggestion,
  linkEvents,
  unlinkEvent,
} from "~/queries/eventSeries";

// The database checks the event-manager role on each of these writes.
export function useLinkEvents() {
  const supabase = useSupabaseClient<Database>();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (eventIds: string[]) => linkEvents(supabase, eventIds),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["events", "series"] }),
  });
}

export function useUnlinkEvent() {
  const supabase = useSupabaseClient<Database>();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (eventId: string) => unlinkEvent(supabase, eventId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["events", "series"] }),
  });
}

export function useDismissEditionSuggestion() {
  const supabase = useSupabaseClient<Database>();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (groups: { eventIds: string[]; otherEventIds: string[] }) =>
      dismissEditionSuggestion(supabase, groups.eventIds, groups.otherEventIds),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["events", "editionDismissals"] }),
  });
}
