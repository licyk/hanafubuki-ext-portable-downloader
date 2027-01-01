import { defineExtension, type Disposable } from "@hanafubuki/extension-sdk";
import { defineComponent, h } from "vue";
import App from "./app/App.vue";
import Settings from "./Settings.vue";
import "./app/style.css";
export default defineExtension({ activate(api) {
  const Page = defineComponent({ inheritAttrs:false, setup:()=>()=>h(App,{api}) });
  const Preferences = defineComponent({ inheritAttrs:false, setup:()=>()=>h(Settings,{api}) });
  let entries: Disposable[] = [];
  const register = () => {
    entries.forEach(e=>e.dispose());
    const zh = (document.documentElement.lang || navigator.language).startsWith("zh");
    entries = [api.contribute.page({id:"downloader",title:zh?"整合包下载":"Portable packages",description:zh?"下载、解压和注册整合包":"Download, extract and register portable packages",home:true,titleBar:false,webuiTab:false,component:Page}),api.contribute.slot({id:"preferences",slot:"settings:sections",title:zh?"整合包下载器":"Portable downloader",order:10,component:Preferences})];
  };
  register(); const observer = new MutationObserver(register); observer.observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
  api.onDispose(()=>{observer.disconnect(); entries.forEach(e=>e.dispose());});
} });
