<script setup lang="ts">
import { PARTICIPATION_STATUS_BADGE_CLASS } from "~/constants/participation";
import { formatEventDate } from "~/mappers/events";
import type { EventEditionViewModel } from "~/mappers/eventSeries";
import { formatFinishTime } from "~/utils/finishTime";

defineProps<{
  editions: EventEditionViewModel[];
  newEditionTarget: string | null;
  canUnlink: boolean;
  isUnlinking: boolean;
}>();

defineEmits<{ unlink: [] }>();

const { t } = useI18n();
</script>

<template>
  <div class="bg-white rounded-xl border border-gray-100 p-5" data-testid="event-editions">
    <div class="flex items-center justify-between gap-3">
      <h2 class="text-sm font-semibold text-gray-900">
        {{ t("eventDetail.editions.title") }}
      </h2>
      <button
        v-if="canUnlink && editions.length > 0"
        type="button"
        :disabled="isUnlinking"
        class="text-xs font-medium text-gray-500 hover:text-gray-900 transition-colors disabled:opacity-50"
        @click="$emit('unlink')"
      >
        {{ t("eventDetail.editions.unlink") }}
      </button>
    </div>

    <p v-if="editions.length === 0" class="text-sm text-gray-500 leading-relaxed mt-1">
      {{ t("eventDetail.editions.empty") }}
    </p>

    <ul v-else class="divide-y divide-gray-50 mt-3">
      <li v-for="edition in editions" :key="edition.id" class="py-3 first:pt-0 last:pb-0">
        <NuxtLink
          :to="`/events/${edition.id}`"
          class="flex flex-wrap items-center justify-between gap-2 group"
        >
          <span class="min-w-0">
            <span class="block text-sm text-gray-700 group-hover:text-gray-900 transition-colors">
              {{ edition.name }}
            </span>
            <span class="block text-xs text-gray-400">
              {{ formatEventDate(edition.eventDate) }}
            </span>
          </span>
          <span v-if="edition.participationStatus" class="flex items-center gap-2">
            <span v-if="edition.finishTimeSeconds" class="text-xs text-gray-400">
              {{ formatFinishTime(edition.finishTimeSeconds) }}
            </span>
            <span
              class="text-xs font-medium px-2 py-0.5 rounded-full"
              :class="PARTICIPATION_STATUS_BADGE_CLASS[edition.participationStatus]"
            >
              {{ t(`events.status.${edition.participationStatus}`) }}
            </span>
          </span>
        </NuxtLink>
      </li>
    </ul>

    <NuxtLink
      v-if="newEditionTarget"
      :to="newEditionTarget"
      class="inline-flex items-center mt-4 text-sm font-medium text-orange-600 hover:text-orange-700 transition-colors"
    >
      {{ t("eventDetail.editions.add") }} →
    </NuxtLink>
  </div>
</template>
