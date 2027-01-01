import type { Component } from "vue";
const host = (globalThis as typeof globalThis & { __hanafubukiRuntime?: { ui?: Record<string, Component> } }).__hanafubukiRuntime?.ui;
if (!host) throw new Error("Hanafubuki UI runtime not available");
export const { BaseInput, BaseTabs, EmptyState, FormField, InfoBar, PathInput, RefreshButton, BaseDropdown, StatusBadge, Tooltip, ProgressBar, SettingsGroup, SettingsRow, BaseCollapsible, DescriptionList, FormSection, SettingsSwitch, LoadingState, RadioMarker } = host;
