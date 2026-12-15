import * as frame from "@hanafubuki/extension-sdk/frame";
import { frameUi } from "@hanafubuki/extension-sdk/ui";
import { createApp } from "vue";
import App from "./App.vue";
import { pickLocale, translator } from "../shared/i18n";
import "./style.css";

// The bundle's Browse asks for a folder without a title; the page names its dialog.
const client = {
  ...frame,
  pickDirectory: () =>
    frame.pickDirectory({
      title: translator(
        pickLocale(frame.locale() ?? undefined, navigator.language),
      )("chooseTitle"),
    }),
};

const app = createApp(App).use(frameUi(client));
app.mount("#app");
window.addEventListener("pagehide", () => app.unmount(), { once: true });
