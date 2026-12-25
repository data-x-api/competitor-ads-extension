// The little of the browsers' extension interface that is used here, for the type checker.
interface Tab {
  id?: number;
  windowId: number;
  url?: string;
}
interface StorageArea {
  get(keys: string | string[]): Promise<{ [key: string]: any }>;
  set(items: { [key: string]: unknown }): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}
interface Extension {
  action: { onClicked: { addListener(listener: (tab: Tab) => void): void } };
  // Chrome and Edge; Firefox has the sidebar instead.
  sidePanel?: { open(options: { windowId: number }): Promise<void> };
  sidebarAction?: { open(): Promise<void> };
  storage: { local: StorageArea; session: StorageArea; onChanged: { addListener(listener: (changes: { [key: string]: { newValue?: any } }, area: string) => void): void } };
  tabs: { query(info: { active: boolean; currentWindow: boolean }): Promise<Tab[]>; create(options: { url: string }): Promise<Tab> };
  windows: { getCurrent(): Promise<{ id?: number }> };
  i18n: { getUILanguage(): string };
  runtime: { getManifest(): { version: string } };
}
declare const chrome: Extension;
export const browser: Extension = chrome;

// Where the page a click was made on is handed to the panel of its window: memory only, gone with the browser.
export const clickKey = (windowId: number): string => `click:${windowId}`;
export interface Click {
  url: string;
  at: number;
}
