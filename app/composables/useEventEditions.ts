import type { MaybeRefOrGetter } from "vue";
import { mapEventEditions } from "~/mappers/eventSeries";
import { getOtherEditions, isLatestEdition } from "~/utils/eventEditions";
import { getLocalDateString } from "~/utils/localDate";

// The other yearly editions of an event, and whether the next one can be added.
export function useEventEditions(eventId: MaybeRefOrGetter<string>) {
  const user = useSupabaseUser();
  const { data: events } = useEventList();
  const { data: members } = useEventSeriesMembers();
  const { data: participations } = useParticipations();
  const today = getLocalDateString();

  const editions = computed(() =>
    mapEventEditions(
      getOtherEditions(toValue(eventId), events.value ?? [], members.value ?? []),
      participations.value ?? [],
    ),
  );

  // Only a past event that has no later edition yet gets the shortcut, and
  // only once the series are known, so it never appears on an older edition.
  const newEditionTarget = computed(() => {
    const current = (events.value ?? []).find((event) => event.id === toValue(eventId));
    if (!user.value || !current || !members.value) return null;
    if (current.event_date >= today) return null;

    return isLatestEdition(current, events.value ?? [], members.value)
      ? `/events/new?from=${current.id}`
      : null;
  });

  const hasEditions = computed(() => editions.value.length > 0);

  return { editions, hasEditions, newEditionTarget };
}
