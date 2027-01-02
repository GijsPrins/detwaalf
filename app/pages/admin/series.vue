<script setup lang="ts">
import { formatEventDate } from "~/mappers/events";
import {
  findEditionSuggestions,
  listEventsAwaitingNextEdition,
  type EditionSuggestion,
} from "~/utils/eventEditions";
import type { EventRow } from "~/queries/events";
import { getLocalDateString } from "~/utils/localDate";

const { t } = useI18n();
useHead(() => ({ title: t("page.adminSeries") }));

const { data: canManage } = useHasRole("admin");
const { data: events } = useEventList();
const { data: members, isError: membersFailed } = useEventSeriesMembers();
const { data: dismissals, isError: dismissalsFailed } = useEditionDismissals();
const { mutateAsync: linkEvents, isPending: isLinking } = useLinkEvents();
const { mutateAsync: dismissSuggestion, isPending: isDismissing } =
  useDismissEditionSuggestion();

const loadFailed = computed(() => membersFailed.value || dismissalsFailed.value);
const actionFailed = ref(false);
const isBusy = computed(() => isLinking.value || isDismissing.value);
// Suggestions need all three lists; a half-loaded set would propose pairs
// that are already linked or were already rejected.
const isLoaded = computed(
  () => !!events.value && !!members.value && !!dismissals.value,
);

const suggestions = computed(() =>
  isLoaded.value
    ? findEditionSuggestions(events.value!, members.value!, dismissals.value!)
    : [],
);
const awaitingNextEdition = computed(() =>
  isLoaded.value
    ? listEventsAwaitingNextEdition(events.value!, members.value!, getLocalDateString())
    : [],
);

function toIds(group: EventRow[]) {
  return group.map((event) => event.id);
}

async function runAction(action: () => Promise<void>) {
  actionFailed.value = false;
  try {
    await action();
  } catch {
    actionFailed.value = true;
  }
}

function linkSuggestion(suggestion: EditionSuggestion<EventRow>) {
  return runAction(() =>
    linkEvents([...toIds(suggestion.groups[0]), ...toIds(suggestion.groups[1])]),
  );
}

function dismiss(suggestion: EditionSuggestion<EventRow>) {
  return runAction(() =>
    dismissSuggestion({
      eventIds: toIds(suggestion.groups[0]),
      otherEventIds: toIds(suggestion.groups[1]),
    }),
  );
}
</script>

<template>
  <div class="page-list-container">
    <div v-if="!canManage" class="text-sm text-gray-400">
      {{ t("admin.notAuthorized") }}
    </div>

    <template v-else>
      <div class="mb-6">
        <h1 class="text-2xl font-bold text-gray-900 mb-1">
          {{ t("admin.series.title") }}
        </h1>
        <p class="text-sm text-gray-500">
          {{ t("admin.series.subtitle") }}
        </p>
      </div>

      <AdminTabs active="series" />

      <p v-if="loadFailed" class="text-sm text-red-600" role="alert">
        {{ t("admin.series.loadFailed") }}
      </p>
      <p v-else-if="!isLoaded" class="text-sm text-gray-400">&hellip;</p>

      <template v-else>
        <div class="bg-white rounded-xl border border-gray-100 p-5 mb-4">
          <h2 class="text-sm font-semibold text-gray-900">
            {{ t("admin.series.suggestions.title") }}
          </h2>
          <p class="text-sm text-gray-500 leading-relaxed mt-1">
            {{ t("admin.series.suggestions.description") }}
          </p>
          <p v-if="actionFailed" class="text-sm text-red-600 mt-2" role="alert">
            {{ t("admin.series.actionFailed") }}
          </p>

          <p v-if="suggestions.length === 0" class="text-sm text-gray-400 mt-4">
            {{ t("admin.series.suggestions.empty") }}
          </p>
          <ul v-else class="divide-y divide-gray-50 mt-4">
            <li
              v-for="suggestion in suggestions"
              :key="suggestion.key"
              class="py-3 first:pt-0 last:pb-0"
            >
              <AdminEditionSuggestion
                :groups="suggestion.groups"
                :disabled="isBusy"
                @link="linkSuggestion(suggestion)"
                @dismiss="dismiss(suggestion)"
              />
            </li>
          </ul>
        </div>

        <div class="bg-white rounded-xl border border-gray-100 p-5">
          <h2 class="text-sm font-semibold text-gray-900">
            {{ t("admin.series.awaiting.title") }}
          </h2>
          <p class="text-sm text-gray-500 leading-relaxed mt-1">
            {{ t("admin.series.awaiting.description") }}
          </p>

          <p v-if="awaitingNextEdition.length === 0" class="text-sm text-gray-400 mt-4">
            {{ t("admin.series.awaiting.empty") }}
          </p>
          <ul v-else class="divide-y divide-gray-50 mt-4">
            <li
              v-for="event in awaitingNextEdition"
              :key="event.id"
              class="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
            >
              <span class="min-w-0">
                <NuxtLink
                  :to="`/events/${event.id}`"
                  class="block text-sm text-gray-700 hover:text-gray-900 transition-colors"
                >
                  {{ event.name }}
                </NuxtLink>
                <span class="block text-xs text-gray-400">
                  {{ formatEventDate(event.event_date) }}
                  <template v-if="event.province?.name">
                    &middot; {{ event.province.name }}
                  </template>
                </span>
              </span>
              <NuxtLink
                :to="`/events/new?from=${event.id}`"
                class="text-sm font-medium text-orange-600 hover:text-orange-700 transition-colors"
              >
                {{ t("admin.series.awaiting.add") }} →
              </NuxtLink>
            </li>
          </ul>
        </div>
      </template>
    </template>
  </div>
</template>
