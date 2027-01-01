<script setup lang="ts">
import { InfoBar, ProgressBar } from "../../nativeUi";
import { computed } from "vue";
import {
  formatBuildDate,
  formatBytes,
  formatPercent,
  formatSpeed,
} from "../../shared/format";
import type { MessageKey, Translate } from "../../shared/i18n";
import { isFinished, jobFraction } from "./jobs";
import type { Job } from "../../shared/contracts";

const props = defineProps<{
  job: Job;
  t: Translate;
  busy: boolean;
  duplicate: boolean;
}>();

const emit = defineEmits<{
  cancel: [];
  pause: [];
  resume: [];
  remove: [];
  retry: [];
  open: [instanceId: string];
}>();

const finished = computed(() => isFinished(props.job));
const fraction = computed(() => jobFraction(props.job));
const stateKey = computed(
  () =>
    `state${props.job.state[0].toUpperCase()}${props.job.state.slice(1)}` as MessageKey,
);

const label = computed(() => {
  const job = props.job;
  const when = job.version
    ? `v${job.version}`
    : job.buildDate
      ? formatBuildDate(job.buildDate)
      : "";
  return when ? `${job.displayName} · ${when}` : job.displayName;
});

const detail = computed(() => {
  const job = props.job;
  if (job.cancelling) return props.t("cancelling");
  if (job.state === "downloading" && job.downloaded > 0) {
    const done = formatBytes(job.downloaded);
    const amount = job.total
      ? props.t("ofTotal", { done, total: formatBytes(job.total) })
      : done;
    return job.speed > 0 ? `${amount} · ${formatSpeed(job.speed)}` : amount;
  }
  if (job.state === "extracting" && fraction.value !== null)
    return formatPercent(fraction.value);

  return "";
});
</script>

<template>
  <li class="job" :aria-label="label">
    <div class="row">
      <div class="text">
        <p class="name">{{ label }}</p>
        <p class="caption text-secondary">
          <span
            :class="{ danger: job.state === 'failed' }"
            aria-live="polite"
            >{{ t(stateKey) }}</span
          >
          <template v-if="detail"> · {{ detail }}</template>
        </p>
      </div>
      <button v-if="job.state === 'downloading' || job.state === 'queued'" type="button" class="btn btn-sm" :disabled="busy || job.cancelling" @click="emit('pause')">{{ t("pause") }}</button>
      <button v-if="job.state === 'paused'" type="button" class="btn btn-sm" :disabled="busy || job.cancelling" @click="emit('resume')">{{ t("resume") }}</button>
      <button
        v-if="!finished"
        type="button"
        class="btn btn-sm"
        :disabled="busy || job.cancelling"
        @click="emit('cancel')"
      >
        {{ t("cancel") }}
      </button>
      <button
        v-if="job.state === 'failed' || job.state === 'cancelled'"
        type="button"
        class="btn btn-sm"
        :disabled="busy || duplicate"
        @click="emit('retry')"
      >
        {{ t(duplicate ? "queued" : "retry") }}
      </button>
      <button
        v-if="finished"
        type="button"
        class="btn btn-sm btn-subtle"
        :disabled="busy"
        @click="emit('remove')"
      >
        {{ t("remove") }}
      </button>
    </div>
    <ProgressBar
      v-if="!finished && job.state !== 'queued'"
      :label="t(stateKey)"
      :value="fraction === null ? null : fraction * 100"
      :tone="job.cancelling ? 'muted' : undefined"
    />
    <p class="caption text-secondary">
      {{ job.filename }} · {{ job.downloadTool }}
    </p>
    <p v-if="job.packagePath" class="caption">
      {{ t("savedPackage") }} · {{ job.packagePath }}
    </p>
    <p v-if="job.archivePath" class="caption">
      {{ t("savedArchive") }} · {{ job.archivePath }}
    </p>
    <InfoBar
      v-if="
        job.state === 'done' &&
        job.packagePath &&
        !job.instances.length &&
        !job.warnings.length
      "
      severity="info"
      :message="t('noRegistration')"
    />
    <InfoBar
      severity="error"
      :open="Boolean(job.error)"
      :message="job.error ?? ''"
    />
    <ul
      v-if="job.warnings.length"
      class="caption text-secondary message warnings"
    >
      <li v-for="(warning, index) in job.warnings" :key="index">
        {{ warning }}
      </li>
    </ul>
    <div v-if="job.instances.length" class="instances">
      <button
        v-for="instance in job.instances"
        :key="instance.id"
        type="button"
        class="btn btn-sm"
        @click="emit('open', instance.id)"
      >
        {{ t("open", { name: instance.name }) }}
      </button>
    </div>
  </li>
</template>

<style scoped>
.job {
  overflow-wrap: anywhere;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3) 0;
  border-top: 1px solid var(--stroke-divider);
}

.job:first-child {
  border-top: 0;
}

.row {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
}

.text {
  flex: 1;
  min-width: 0;
}

.name {
  overflow-wrap: anywhere;
}

.message {
  overflow-wrap: anywhere;
}

.warnings {
  margin: 0;
  padding-left: var(--space-4);
}

.instances {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
</style>
