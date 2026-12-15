<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import {
  BaseInput,
  BaseTabs,
  EmptyState,
  LoadingState,
  StatusBadge,
} from "@hanafubuki/extension-sdk/ui";
import type { Page } from "../../shared/page";
import type { Source, Channel } from "../../shared/contracts";
import PackageCard from "./PackageCard.vue";
const props = defineProps<{ page: Page; platform: string }>();
const emit = defineEmits<{ configure: [] }>();
const list = props.page.list;
const view = list.view;
const rows = ref<HTMLElement>();
const sources = [
  { value: "modelscope", label: "ModelScope" },
  { value: "huggingface", label: "Hugging Face" },
];
const channels = computed(() =>
  (["stable", "nightly"] as const).map((value) => ({
    value,
    label: props.page.t(value),
  })),
);
async function move(direction: number) {
  const items = list.visible;
  const at = items.findIndex((pkg) => pkg.key === list.selected?.key);
  if (at < 0) return;
  view.select(items[(at + direction + items.length) % items.length].key);
  await nextTick();
  focus();
}
function focus() {
  rows.value?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
}
function choose(key: string) {
  view.select(key);
  if (props.page.display.compact) emit("configure");
}
defineExpose({ focus });
</script>
<template>
  <section class="stack catalog">
    <div class="line spread">
      <h2>{{ page.t("packages") }}</h2>
      <StatusBadge tone="neutral">{{
        page.t("results", { count: list.visible.length })
      }}</StatusBadge>
      <button
        v-if="page.display.compact && list.selected"
        type="button"
        class="btn btn-sm"
        @click="emit('configure')"
      >
        {{ page.t("configure") }}
      </button>
    </div>
    <div class="line">
      <BaseTabs
        selection-mode="radio"
        :items="sources"
        :label="page.t('source')"
        :model-value="view.source"
        @update:model-value="page.source($event as Source)"
      />
      <BaseTabs
        selection-mode="radio"
        :items="channels"
        :label="page.t('channel')"
        :model-value="view.channel"
        @update:model-value="view.switchChannel($event as Channel)"
      />
    </div>
    <BaseInput
      type="search"
      :model-value="view.query"
      :aria-label="page.t('search')"
      :placeholder="page.t('search')"
      @update:model-value="view.query = String($event ?? '')"
    />
    <LoadingState
      v-if="
        !view.error &&
        !page.display.offline &&
        (!view.loaded ||
          (!view.rows.length && page.state?.catalog.status === 'loading'))
      "
      :text="page.t('loading')"
    />
    <div
      v-if="list.visible.length"
      ref="rows"
      class="choices"
      role="radiogroup"
      :aria-label="page.t('packages')"
      :aria-busy="view.loading"
      @keydown.up.prevent="move(-1)"
      @keydown.down.prevent="move(1)"
      @keydown.left.prevent="move(-1)"
      @keydown.right.prevent="move(1)"
    >
      <PackageCard
        v-for="pkg in list.visible"
        :key="pkg.key"
        :pkg="pkg"
        :channel="view.channel"
        :selected="pkg.key === list.selected?.key"
        :t="page.t"
        @choose="choose(pkg.key)"
      />
    </div>
    <EmptyState
      v-else-if="
        view.loaded &&
        !view.loading &&
        !view.error &&
        page.state?.catalog.status === 'ready'
      "
      :text="
        view.query
          ? page.t('noMatch', { query: view.query })
          : page.t('noPackages', { platform })
      "
    >
      <template v-if="view.query" #action
        ><button class="btn" type="button" @click="view.query = ''">
          {{ page.t("clear") }}
        </button></template
      >
    </EmptyState>
  </section>
</template>
<style scoped>
.choices {
  display: grid;
  gap: var(--space-2);
  max-height: max(280px, 49vh);
  overflow-y: auto;
  padding: var(--space-1);
  margin: calc(-1 * var(--space-1));
  align-content: start;
  overscroll-behavior: contain;
}
</style>
