import { useQuery } from "@tanstack/vue-query";
import type { Database } from "~/types/database.types";
import { fetchEditionDismissals } from "~/queries/eventSeries";

// Rejected edition suggestions. RLS returns nothing to non-managers.
export function useEditionDismissals() {
  const supabase = useSupabaseClient<Database>();
  const user = useSupabaseUser();

  return useQuery({
    queryKey: computed(() => ["events", "editionDismissals", user.value?.sub ?? null]),
    queryFn: () => fetchEditionDismissals(supabase),
  });
}
