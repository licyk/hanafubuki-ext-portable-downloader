import { computed, reactive, shallowRef } from "vue";
import { catalog } from "../features/catalog/catalog";
import { selection } from "../features/selection/selection";
import { isFinished, isQueued } from "../features/queue/jobs";
import { message, subscribe, type Client } from "./client";
import { pickLocale, translator } from "./i18n";
import type { DownloaderState, Job, Request, Source } from "./contracts";

export function downloader(client: Client, fallback: string) {
  const state = shallowRef<DownloaderState | null>(null);
  const list = catalog(client);
  const options = selection(() => state.value, list);
  const display = reactive({
    locale: "",
    compact: false,
    error: "",
    offline: false,
    busy: false,
    queueExpanded: false,
  });
  const language = computed(() =>
    pickLocale(display.locale || state.value?.locale, fallback),
  );
  const t = computed(() => translator(language.value));
  const active = computed(
    () => state.value?.jobs.filter((job) => !isFinished(job)) ?? [],
  );
  const finished = computed(
    () => state.value?.jobs.filter(isFinished).reverse() ?? [],
  );
  let connection: ReturnType<typeof subscribe> | undefined;
  let revision = -1;
  function receive(value: DownloaderState) {
    if (!state.value) {
      list.view.source = value.settings.source;
      list.view.channel = value.settings.channel;
    }
    state.value = value;
    if (display.offline) display.error = "";
    display.offline = false;
    if (revision !== value.catalog.revision) {
      revision = value.catalog.revision;
      void list.view.load(revision);
    }
  }
  function start() {
    connection = subscribe(client, {
      state: receive,
      locale: (locale) => (display.locale = locale),
      compact: (compact) => (display.compact = compact),
      disconnected(reason) {
        revision = -1;
        list.view.reset();
        display.offline = true;
        display.error = reason;
      },
    });
  }
  function close() {
    connection?.close();
    list.view.reset();
  }
  function source(value: Source) {
    if (list.view.source === value) return;
    list.view.reset();
    list.view.source = value;
    if (state.value) void list.view.load(revision);
  }
  async function perform(work: () => Promise<unknown>) {
    if (display.busy) return;
    display.busy = true;
    display.error = "";
    try {
      await work();
      return true;
    } catch (error) {
      display.error = message(error);
      return false;
    } finally {
      display.busy = false;
    }
  }
  function refresh() {
    if (!state.value || display.offline) {
      display.error = "";
      return connection?.read();
    }
    if (list.view.error) return list.view.load(revision, true);
    return perform(() => client.call("refresh", {}));
  }
  async function jobAction<T>(action: string, params: T) {
    if (display.offline) return;
    return perform(async () => {
      await client.call(action, params);
      // A mutation can complete between throttled notifications.
      await connection?.read();
    });
  }
  async function enqueue(request: Request | null = options.request) {
    if (
      !request ||
      isQueued(state.value?.jobs ?? [], request.filename, request.folder)
    )
      return false;
    const added = await jobAction("enqueue", request);
    if (added) display.queueExpanded = true;
    return !!added;
  }
  function retry(job: Job) {
    if (!["failed","cancelled"].includes(job.state) || isQueued(state.value?.jobs ?? [],job.filename,job.folder)) return false;
    return jobAction("retry", { jobId: job.id });
  }
  function remove(job: Job) {
    if (isFinished(job)) return jobAction("remove", { jobId: job.id });
  }
  function cancel(job: Job) {
    if (!isFinished(job) && !job.cancelling)
      return jobAction("cancel", { jobId: job.id });
  }
  return reactive({
    state,
    display,
    language,
    t,
    list,
    options,
    active,
    finished,
    start,
    close,
    refresh,
    source,
    enqueue,
    retry,
    cancel,
    pause: (job: Job) => jobAction("pause", { jobId: job.id }),
    resume: (job: Job) => jobAction("resume", { jobId: job.id }),
    remove,
    clear: () => jobAction("clearFinished", {}),
    open: (id: string) => perform(() => client.navigateInstance(id)),
  });
}
export type Page = ReturnType<typeof downloader>;
