<script setup lang="ts">
import { computed } from "vue";
import { StatusBadge, RadioMarker } from "@hanafubuki/extension-sdk/ui";
import type { Package, Channel } from "../../shared/contracts";
import type { Translate } from "../../shared/i18n";
import { formatBytes } from "../../shared/format";
import { releaseLabel } from "./filter";
const props = defineProps<{
  pkg: Package;
  channel: Channel;
  selected: boolean;
  t: Translate;
}>();
defineEmits<{ choose: [] }>();
const entries = computed(() => props.pkg[props.channel]);
const tones = {
  supported: "success",
  unsupported: "warning",
  unknown: "neutral",
} as const;
</script>
<template>
  <button
    class="package surface-card"
    :class="{ selected }"
    type="button"
    role="radio"
    :aria-checked="selected"
    :tabindex="selected ? 0 : -1"
    @click="$emit('choose')"
  >
    <RadioMarker :checked="selected" />
    <span class="copy">
      <span class="line"
        ><strong>{{ pkg.displayName }}</strong>
        <StatusBadge :tone="tones[pkg.compatibility]" dot>{{
          t(pkg.compatibility)
        }}</StatusBadge>
      </span>
      <span v-if="pkg.description" class="caption text-secondary">{{
        pkg.description
      }}</span>
      <span v-if="entries[0]" class="line caption text-secondary">
        <span>{{ releaseLabel(entries[0]) }}</span>
        <span v-if="entries[0].size">{{ formatBytes(entries[0].size) }}</span>
        <span v-if="entries.length > 1">{{
          t("files", { count: entries.length })
        }}</span>
      </span>
      <span v-else class="caption text-secondary">{{
        t(channel === "nightly" ? "noBuilds_nightly" : "noBuilds_stable")
      }}</span>
    </span>
  </button>
</template>
<style scoped>
.package {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  text-align: start;
  padding: var(--space-3);
  width: 100%;
  color: var(--text-primary);
  font: inherit;
  transition:
    background-color var(--motion-state),
    border-color var(--motion-selection);
}
.package:hover {
  background: var(--fill-card-hover);
}
.package.selected {
  border-color: var(--accent-indicator);
}
.copy {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
  overflow-wrap: anywhere;
}
strong {
  font: var(--type-body-strong);
}
</style>
