import { computed, reactive } from "vue";
import type {
  DownloaderState,
  Settings,
  Request,
} from "../../shared/contracts";
import type { CatalogModel } from "../catalog/catalog";
import { isQueued } from "../queue/jobs";

export function selection(
  state: () => DownloaderState | null,
  catalog: CatalogModel,
) {
  const edit = reactive<
    Partial<
      Pick<
        Settings,
        "autoExtract" | "deleteArchive" | "downloadTool" | "defaultFolder"
      >
    >
  >({});
  const folder = computed(
    () =>
      edit.defaultFolder ??
      (state()?.settings.defaultFolder || state()?.instancesDir || ""),
  );
  const autoExtract = computed(
    () => edit.autoExtract ?? state()?.settings.autoExtract ?? true,
  );
  const deleteArchive = computed(
    () => edit.deleteArchive ?? state()?.settings.deleteArchive ?? false,
  );
  const downloadTool = computed(
    () => edit.downloadTool ?? state()?.settings.downloadTool ?? "aria2",
  );
  const queued = computed(() =>
    isQueued(
      state()?.jobs ?? [],
      catalog.file?.filename ?? "",
      folder.value.trim(),
    ),
  );
  const request = computed<Request | null>(() => {
    const pkg = catalog.selected;
    const entry = catalog.file;
    if (
      !pkg ||
      !entry ||
      !folder.value.trim() ||
      queued.value ||
      catalog.view.loading ||
      catalog.view.error
    )
      return null;
    return {
      key: pkg.key,
      filename: entry.filename,
      folder: folder.value.trim(),
      source: catalog.view.source,
      channel: catalog.view.channel,
      autoExtract: autoExtract.value,
      deleteArchive: autoExtract.value && deleteArchive.value,
      downloadTool: downloadTool.value,
    };
  });
  return reactive({
    edit,
    folder,
    autoExtract,
    deleteArchive,
    downloadTool,
    queued,
    request,
  });
}
