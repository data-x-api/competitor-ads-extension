// Builds the extension: `dist/chromium` and `dist/firefox`, and the zip of each a store takes (pack.ts).
//
//   npm run build --workspace @dataxapi/extension-ads
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pack, sayPacked, type Extension } from "@dataxapi/extension/scripts/pack";
import { ABOUT, NAMES } from "../src/about.js";
import { capabilitiesOf } from "../src/libraries.js";

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const EXTENSION: Extension = { root, name: "dataxapi-ads", about: ABOUT, names: NAMES, catalog: async () => (await import("@dataxapi/extension/scripts/entries")).entriesOf(capabilitiesOf()) };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await pack(EXTENSION);
  sayPacked(root);
}
