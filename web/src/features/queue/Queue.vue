<script setup lang="ts">
import { computed, ref } from "vue";
import {
  BaseCollapsible,
  ProgressBar,
  StatusBadge,
} from "../../nativeUi";
import JobItem from "./JobItem.vue";
import { isQueued, jobFraction } from "./jobs";
import type { Page } from "../../shared/page";
const props = defineProps<{ page: Page }>();
const progress = computed(() => {
  const first = props.page.active[0];
  const fraction = first ? jobFraction(first) : null;
  return fraction === null ? null : fraction * 100;
});
const history = ref(false);
</script>
<template>
  <section class="stack">
    <div class="line">
      <h2>{{ page.t("downloads") }}</h2>
      <StatusBadge v-if="page.active.length" tone="accent" dot>{{
        page.t("activity", { count: page.active.length })
      }}</StatusBadge>
    </div>
    <p v-if="!page.state?.jobs.length" class="text-secondary">
      {{ page.t("noJobs") }}
    </p>
    <BaseCollapsible
      v-if="page.active.length"
      v-model="page.display.queueExpanded"
    >
      <template #summary
        >{{ page.active[0].displayName }} ·
        {{ page.active[0].downloadTool }}</template
      >
      <ul class="card-list">
        <JobItem
          v-for="job in page.active"
          :key="job.id"
          :job="job"
          :t="page.t"
          :busy="page.display.busy || page.display.offline"
          :duplicate="false"
          @cancel="page.cancel(job)"
          @pause="page.pause(job)"
          @resume="page.resume(job)"
        />
      </ul>
    </BaseCollapsible>
    <ProgressBar
      v-if="page.active.length && !page.display.queueExpanded"
      :label="page.t('downloads')"
      :value="progress"
    />
    <BaseCollapsible v-if="page.finished.length" v-model="history">
      <template #summary
        >{{ page.t("history") }} · {{ page.finished.length }} ·
        {{ page.finished[0].displayName }}</template
      >
      <div class="line spread">
        <p class="caption text-secondary">{{ page.t("historyHelp") }}</p>
        <button
          class="btn btn-sm"
          type="button"
          :disabled="page.display.busy"
          @click="page.clear()"
        >
          {{ page.t("clearFinished") }}
        </button>
      </div>
      <ul class="card-list">
        <JobItem
          v-for="job in page.finished"
          :key="job.id"
          :job="job"
          :t="page.t"
          :busy="page.display.busy || page.display.offline"
          :duplicate="isQueued(page.active, job.filename, job.folder)"
          @retry="page.retry(job)"
          @remove="page.remove(job)"
          @open="page.open"
        />
      </ul>
    </BaseCollapsible>
  </section>
</template>
