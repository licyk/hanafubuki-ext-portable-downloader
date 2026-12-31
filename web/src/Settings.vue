<script setup lang="ts">
import type { ExtensionApi } from "@hanafubuki/extension-sdk";
import { onMounted, ref, computed } from "vue";
import en from "../../locales/en.json";
import zh from "../../locales/zh.json";
const props = defineProps<{api:ExtensionApi}>();
const values = ref<Record<string,unknown>>({source:"modelscope",channel:"nightly",downloadTool:"aria2",autoExtract:true,deleteArchive:false,defaultFolder:""});
const error = ref("");
const t = computed(()=> (document.documentElement.lang || navigator.language).startsWith("zh") ? zh.settings : en.settings);
onMounted(async()=>{try{values.value={...values.value,...await props.api.settings.get()};}catch(e){error.value=String(e);}});
async function save(key:string,value:unknown){try{await props.api.settings.patch({[key]:value}); values.value={...values.value,[key]:value};error.value="";}catch(e){error.value=String(e);}}
async function browse(){const dir=await props.api.ui.pickDirectory(t.value.defaultFolder,String(values.value.defaultFolder));if(dir)await save("defaultFolder",dir);}
</script>
<template><section class="hf-portable-downloader settings">
<p v-if="error" role="alert">{{ error }}</p>
<label v-for="(choices,key) in {source:['modelscope','huggingface'],channel:['nightly','stable'],downloadTool:['aria2','requests']}" :key="key">{{ t[key] }} <select :value="values[key]" @change="save(key,($event.target as HTMLSelectElement).value)"><option v-for="v in choices" :key="v" :value="v">{{ v==='nightly'||v==='stable'?t[v]:v }}</option></select><small>{{ t[`${key}Help`] }}</small></label>
<label v-for="key in ['autoExtract','deleteArchive'] as const" :key="key"><input type="checkbox" :checked="Boolean(values[key])" @change="save(key,($event.target as HTMLInputElement).checked)"/>{{t[key]}}<small>{{t[`${key}Help` as const]}}</small></label>
<label>{{ t.defaultFolder }}<input :value="values.defaultFolder" @change="save('defaultFolder',($event.target as HTMLInputElement).value)"/><button type="button" class="btn" @click="browse">{{t.defaultFolder}}</button><small>{{t.defaultFolderHelp}}</small></label>
</section></template>
<style scoped>.settings{display:grid;gap:1rem;padding:1rem}.settings label{display:grid;gap:.5rem}.settings small{opacity:.75}.settings input,.settings select{max-width:100%}</style>
