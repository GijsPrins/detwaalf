import { useQuery } from "@tanstack/vue-query";
import type { Database } from "~/types/database.types";
import { fetchEventSeriesMembers } from "~/queries/eventSeries";

// Which events are editions of the same yearly event.
export function useEventSeriesMembers() {
  const supabase = useSupabaseClient<Database>();

  return useQuery({
    queryKey: ["events", "series"],
    queryFn: () => fetchEventSeriesMembers(supabase),
  });
}
