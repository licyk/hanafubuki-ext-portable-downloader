<script setup lang="ts">
import { computed, nextTick, onMounted, onScopeDispose, ref } from "vue";
import type { ExtensionApi } from "@hanafubuki/extension-sdk";
import { nativeClient } from "../shared/client";
import {
  RefreshButton,
  StatusBadge,
  InfoBar,
  LoadingState,
} from "../nativeUi";
import { downloader } from "../shared/page";
import type { MessageKey } from "../shared/i18n";
import { formatUpdateTime } from "../shared/format";
import Catalog from "../features/catalog/Catalog.vue";
import Options from "../features/selection/Options.vue";
import Queue from "../features/queue/Queue.vue";

const props = defineProps<{ api: ExtensionApi }>();
const root = ref<HTMLElement>();
const page = downloader(nativeClient(props.api, () => root.value), document.documentElement.lang || navigator.language);
const catalog = ref<InstanceType<typeof Catalog>>();
const options = ref<HTMLElement>();
const queue = ref<HTMLElement>();
const platform = computed(() => {
  const name = page.state?.platform || "";
  return ["linux", "macos", "windows"].includes(name)
    ? page.t(("platform_" + name) as MessageKey)
    : name;
});
const gpu = computed(() => {
  const gpu = page.state?.gpu;
  if (!gpu?.detected) return page.t("gpuUnknown");
  if (!gpu.vendors.length) return page.t("gpuNone");
  return page.t("gpuDetected", {
    vendors: gpu.vendors
      .map((v) => page.t(("vendor_" + v) as MessageKey))
      .join(" · "),
  });
});
const notes = computed(() => {
  const info = page.state?.catalog;
  if (!info) return "";
  const format = (text: string) => formatUpdateTime(text, page.language);
  return [
    info.updateTime
      ? page.t(info.fromCache ? "cached" : "updated", {
          time: format(info.updateTime),
        })
      : "",
    info.refreshedAt
      ? page.t("updatedNow", { time: format(info.refreshedAt) })
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
});
const warning = computed(
  () => page.list.view.error || page.state?.catalog.error,
);
const loading = computed(
  () => page.state?.catalog.status === "loading" || page.list.view.loading,
);
async function jump(target?: HTMLElement) {
  await nextTick();
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: "start" });
}
onMounted(page.start);
onScopeDispose(page.close);
</script>
<template>
  <main ref="root" class="hf-portable-downloader stack" :class="{ compact: page.display.compact }">
    <header class="stack">
      <div class="line spread">
        <h1>{{ page.t("title") }}</h1>
        <div class="line">
          <button
            v-if="page.active.length || page.finished.length"
            class="btn"
            type="button"
            @click="jump(queue)"
          >
            {{
              page.active.length
                ? page.t("activity", { count: page.active.length })
                : page.t("waitingQueue")
            }}
          </button>
          <RefreshButton
            :busy="loading"
            :disabled="page.display.busy"
            :label="page.t('refresh')"
            @click="page.refresh()"
          />
        </div>
      </div>
      <div v-if="page.state" class="line">
        <StatusBadge tone="neutral">{{ platform }}</StatusBadge>
        <StatusBadge tone="neutral">{{ gpu }}</StatusBadge>
        <span class="caption text-secondary">{{ notes }}</span>
      </div>
    </header>
    <InfoBar
      v-if="page.display.error || page.display.offline"
      class="feedback"
      severity="error"
      :message="page.display.error || page.t('offline')"
      @dismiss="page.display.error = ''"
    >
      <template v-if="page.display.offline" #action
        ><button type="button" class="btn" @click="page.refresh()">
          {{ page.t("retry") }}
        </button></template
      >
    </InfoBar>
    <InfoBar
      v-if="warning"
      :severity="page.list.view.rows.length ? 'warning' : 'error'"
      :message="page.t('loadFailed', { error: warning })"
    >
      <template #action
        ><button
          type="button"
          class="btn"
          :disabled="loading"
          @click="page.refresh()"
        >
          {{ page.t("retry") }}
        </button></template
      >
    </InfoBar>
    <LoadingState
      v-if="!page.state && !page.display.offline"
      :text="page.t('loading')"
    />
    <template v-if="page.state">
      <div class="panes">
        <Catalog
          ref="catalog"
          :page="page"
          :platform="platform"
          @configure="jump(options)"
        />
        <div tabindex="-1" ref="options">
          <Options
            :page="page"
            @back="catalog?.focus()"
            @queued="jump(queue)"
          />
        </div>
      </div>
      <div tabindex="-1" ref="queue"><Queue :page="page" /></div>
    </template>
  </main>
</template>
