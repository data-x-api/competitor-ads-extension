// The manifest of an extension built from this directory: what it is and the little it asks for, the same for each. One
// for Chrome and Edge, one for Firefox, which has a sidebar where the others have a side panel.
export interface About {
  version: string;
  // Firefox's own name for it, for good.
  gecko: string;
  // What its toolbar icon says.
  title: string;
  // What its requests and its links to the site say they come from.
  source: string;
}
export function manifestOf(target: "chromium" | "firefox", { version, gecko, title, source }: About): object {
  const icons = Object.fromEntries([16, 32, 48, 128].map((size) => [size, `icons/${size}.png`]));
  return {
    manifest_version: 3,
    name: "__MSG_name__",
    description: "__MSG_description__",
    default_locale: "en",
    version,
    homepage_url: `https://dataxapi.com/?ref=${source}`,
    icons,
    action: { default_icon: icons, default_title: title },
    // activeTab: the address of a tab, only once its toolbar icon is clicked. storage: the key and the last exports.
    permissions: ["activeTab", "storage", ...(target === "chromium" ? ["sidePanel"] : [])],
    // The one address it may ask.
    host_permissions: ["https://api.dataxapi.com/*"],
    content_security_policy: { extension_pages: "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src https://api.dataxapi.com" },
    ...(target === "chromium"
      ? { minimum_chrome_version: "116", background: { service_worker: "background.js", type: "module" }, side_panel: { default_path: "panel.html" } }
      : {
          // Mozilla's rule: what is stored must not come from a private window.
          incognito: "not_allowed",
          background: { scripts: ["background.js"], type: "module" },
          sidebar_action: { default_panel: "panel.html", default_title: title, default_icon: icons, open_at_install: false },
          browser_specific_settings: { gecko: { id: gecko, strict_min_version: "140.0", data_collection_permissions: { required: ["authenticationInfo", "browsingActivity"] } } },
        }),
  };
}
