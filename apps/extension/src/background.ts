// A click on the toolbar icon: the one moment the extension learns an address. It opens the panel and hands it the
// address of the tab that was clicked on. Nothing else wakes this script, and it asks the network for nothing.
import { browser, clickKey, type Click } from "./browser.js";
import { hasAgreed } from "./store.js";

browser.action.onClicked.addListener((tab) => {
  // First, and with nothing waited for: the panel opens only straight from the click.
  void (browser.sidePanel ? browser.sidePanel.open({ windowId: tab.windowId }) : browser.sidebarAction?.open());
  const click: Click = { url: tab.url ?? "", at: Date.now() };
  // Before the person has agreed to it (the panel asks), the address is not kept, not even for a moment.
  void hasAgreed().then((agreed) => (agreed ? browser.storage.session.set({ [clickKey(tab.windowId)]: click }) : undefined));
});
