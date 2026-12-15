<script setup lang="ts">
import { computed, ref } from "vue";
import {
  BaseCollapsible,
  BaseDropdown,
  DescriptionList,
  FormField,
  FormSection,
  InfoBar,
  PathInput,
  SettingsRow,
  SettingsSwitch,
  StatusBadge,
  useUiStrings,
} from "@hanafubuki/extension-sdk/ui";
import type { Page } from "../../shared/page";
import type { DownloadTool } from "../../shared/contracts";
import { formatBytes } from "../../shared/format";
import { releaseLabel } from "../catalog/filter";
const props = defineProps<{ page: Page }>();
const emit = defineEmits<{ back: []; queued: [] }>();
const list = props.page.list;
const options = props.page.options;
const expanded = ref(false);
const strings = useUiStrings();
const builds = computed(() =>
  list.entries.map((entry) => ({
    value: entry.filename,
    label: releaseLabel(entry),
    alias: entry.size ? formatBytes(entry.size) : undefined,
  })),
);
const tools = [
  { value: "aria2", label: "aria2" },
  { value: "requests", label: "requests" },
];
async function enqueue() {
  if (await props.page.enqueue()) emit("queued");
}
</script>
<template>
  <section class="stack">
    <div class="line spread">
      <h2>{{ page.t("selection") }}</h2>
      <button
        v-if="page.display.compact"
        type="button"
        class="btn btn-sm"
        @click="emit('back')"
      >
        {{ page.t("back") }}
      </button>
    </div>
    <div v-if="list.selected" class="surface-card stack selection">
      <div class="line spread">
        <h3>{{ list.selected.displayName }}</h3>
        <StatusBadge
          :tone="list.view.channel === 'stable' ? 'success' : 'neutral'"
          >{{ page.t(list.view.channel) }}</StatusBadge
        >
      </div>
      <InfoBar
        v-if="list.selected.compatibility !== 'supported'"
        :severity="
          list.selected.compatibility === 'unsupported' ? 'warning' : 'info'
        "
        :message="
          page.t(
            list.selected.compatibility === 'unknown'
              ? 'unknownHelp'
              : 'wrongGpu',
          )
        "
      />
      <template v-if="list.file">
        <FormField :label="page.t('version')">
          <template #default="{ controlId }">
            <BaseDropdown
              :id="controlId"
              :options="builds"
              :label="page.t('version')"
              :model-value="list.file.filename"
              @update:model-value="list.view.filename = $event"
            />
          </template>
        </FormField>
        <div class="stack file">
          <span class="caption">{{ list.file.filename }}</span>
          <DescriptionList
            :rows="[
              {
                label: page.t('source'),
                value:
                  (list.view.source === 'modelscope'
                    ? 'ModelScope'
                    : 'Hugging Face') +
                  (list.file.size ? ' · ' + formatBytes(list.file.size) : ''),
              },
            ]"
          />
        </div>
      </template>
      <InfoBar
        v-else
        severity="info"
        :title="page.t('notAvailable')"
        :message="page.t('incomplete')"
      />
      <FormField
        :label="page.t('folder')"
        :hint="options.folder || page.t('folderHelp')"
      >
        <template v-if="options.edit.defaultFolder !== undefined" #label-suffix
          ><button
            class="btn btn-sm btn-subtle"
            type="button"
            @click="delete options.edit.defaultFolder"
          >
            {{ page.t("clearPath") }}
          </button></template
        >
        <template #default="{ controlId }">
          <PathInput
            :id="controlId"
            :model-value="options.folder"
            :browse-label="strings.t('common.actions.browseDirectory')"
            @update:model-value="options.edit.defaultFolder = $event ?? ''"
          />
        </template>
      </FormField>
      <BaseCollapsible v-model="expanded">
        <template #summary
          >{{ page.t("advanced") }} · {{ options.downloadTool }}</template
        >
        <FormSection :title="page.t('tool')">
          <BaseDropdown
            :options="tools"
            :label="page.t('tool')"
            :model-value="options.downloadTool"
            @update:model-value="
              options.edit.downloadTool = $event as DownloadTool
            "
          />
          <SettingsRow :title="page.t('autoExtract')" control-id="extract">
            <SettingsSwitch
              id="extract"
              :model-value="options.autoExtract"
              @update:model-value="options.edit.autoExtract = $event"
            />
          </SettingsRow>
          <SettingsRow
            :title="page.t('deleteArchive')"
            control-id="delete-archive"
          >
            <SettingsSwitch
              id="delete-archive"
              :disabled="!options.autoExtract"
              :model-value="options.autoExtract && options.deleteArchive"
              @update:model-value="options.edit.deleteArchive = $event"
            />
          </SettingsRow>
        </FormSection>
      </BaseCollapsible>
      <p v-if="options.autoExtract" class="text-secondary caption">
        {{ page.t("autoExtract")
        }}<span v-if="options.deleteArchive">
          · {{ page.t("deleteArchive") }}</span
        >
      </p>
      <InfoBar
        v-if="options.queued || !options.folder.trim()"
        severity="info"
        :message="page.t(options.queued ? 'duplicate' : 'folderMissing')"
      />
      <button
        type="button"
        class="btn btn-primary"
        :disabled="
          !options.request || page.display.busy || page.display.offline
        "
        @click="enqueue"
      >
        {{ page.t(options.queued ? "queued" : "download") }}
      </button>
    </div>
    <p v-else class="text-secondary">
      {{ page.t(list.view.loading ? "waiting" : "incomplete") }}
    </p>
  </section>
</template>
<style scoped>
.selection {
  padding: var(--space-4);
  overflow-wrap: anywhere;
}
.file {
  gap: var(--space-1);
}
</style>
