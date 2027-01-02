<script setup lang="ts">
import { formatEventDate } from "~/mappers/events";

interface SuggestedEvent {
  id: string;
  name: string;
  event_date: string;
  location: string | null;
}

defineProps<{
  groups: [SuggestedEvent[], SuggestedEvent[]];
  disabled: boolean;
}>();

defineEmits<{ link: []; dismiss: [] }>();

const { t } = useI18n();
</script>

<template>
  <div
    class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
    data-testid="edition-suggestion"
  >
    <ul class="min-w-0 flex flex-col gap-1">
      <template v-for="(group, index) in groups" :key="index">
        <li v-if="index > 0" class="text-xs text-gray-400">
          {{ t("admin.series.suggestions.and") }}
        </li>
        <li v-for="event in group" :key="event.id">
          <NuxtLink
            :to="`/events/${event.id}`"
            class="text-sm text-gray-700 hover:text-gray-900 transition-colors"
          >
            {{ event.name }}
          </NuxtLink>
          <span class="text-xs text-gray-400">
            &middot; {{ formatEventDate(event.event_date) }}
            <template v-if="event.location">&middot; {{ event.location }}</template>
          </span>
        </li>
      </template>
    </ul>

    <div class="flex shrink-0 items-center gap-3">
      <button
        type="button"
        :disabled="disabled"
        class="text-sm font-medium text-gray-500 hover:text-gray-900 transition-colors disabled:opacity-50"
        @click="$emit('dismiss')"
      >
        {{ t("admin.series.suggestions.dismiss") }}
      </button>
      <button
        type="button"
        :disabled="disabled"
        class="inline-flex items-center rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white hover:bg-orange-700 transition-colors disabled:opacity-50"
        @click="$emit('link')"
      >
        {{ t("admin.series.suggestions.link") }}
      </button>
    </div>
  </div>
</template>
