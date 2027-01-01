import { computed, reactive, shallowRef } from "vue";
import type {
  Channel,
  Source,
  Package,
  PackagesAnswer,
} from "../../shared/contracts";
import { message, type Client } from "../../shared/client";
import { filterPackages, sortPackages } from "./filter";

export function catalog(client: Client) {
  let sequence = 0;
  let loaded = "";
  const view = reactive({
    source: "modelscope" as Source,
    channel: "nightly" as Channel,
    loading: false,
    loaded: false,
    error: "",
    query: "",
    rows: shallowRef<Package[]>([]),
    key: "",
    filename: "",
    async load(revision: number, force = false) {
      const source = view.source;
      const target = source + "-" + revision;
      if (!force && loaded === target) return;
      const request = ++sequence;
      loaded = target;
      view.loading = true;
      view.error = "";
      try {
        const answer = await client.call<PackagesAnswer>("packages", {
          source,
        });
        if (request !== sequence || answer.source !== view.source) return;
        view.rows = answer.packages;
        view.loaded = true;
        loaded = source + "-" + answer.revision;
      } catch (failure) {
        if (request !== sequence) return;
        view.error = message(failure);
        loaded = "";
      } finally {
        if (request === sequence) view.loading = false;
      }
    },
    reset() {
      ++sequence;
      loaded = "";
      view.rows = [];
      view.loaded = false;
      view.loading = false;
      view.key = "";
      view.filename = "";
      view.error = "";
    },
    select(key: string) {
      if (view.key !== key) view.filename = "";
      view.key = key;
    },
    switchChannel(channel: Channel) {
      if (view.channel !== channel) view.filename = "";
      view.channel = channel;
    },
  });
  const visible = computed(() =>
    sortPackages(filterPackages(view.rows, view.query), view.channel),
  );
  const selected = computed(
    () => visible.value.find((p) => p.key === view.key) ?? visible.value[0],
  );
  const entries = computed(() => selected.value?.[view.channel] ?? []);
  const file = computed(
    () =>
      entries.value.find((item) => item.filename === view.filename) ??
      entries.value[0],
  );
  return reactive({ view, visible, selected, entries, file });
}
export type CatalogModel = ReturnType<typeof catalog>;
