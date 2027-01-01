import { defineConfig, type Plugin } from "vite";
import vue from "@vitejs/plugin-vue";
import { hanafubukiExtension } from "@hanafubuki/extension-sdk/vite";

export default defineConfig({
  plugins: [vue(), hanafubukiExtension({ entry: "src/index.ts", manifest: "../extension.json" }) as unknown as Plugin],
  build: { outDir: "../dist", emptyOutDir: false },
});
