// Packs an extension built from this directory: `dist/chromium` and `dist/firefox`, each a directory a browser loads
// unpacked, and the zip of each a store takes. No code is fetched when it runs: everything is in the package.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import type { CatalogOf } from "../src/catalog.js";
import { manifestOf, type About } from "../src/manifest.js";
import { zip } from "../src/zip.js";

export const shared = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export interface Extension {
  // Its own directory: src/panel.ts, src/panel.html, src/panel.css if it adds to the shared one, assets/.
  root: string;
  // What its zips are called: `<name>-chromium-<version>.zip`.
  name: string;
  about: Omit<About, "version">;
  // What the stores show, by locale.
  names: { readonly [locale: string]: { name: string; description: string } };
  // The endpoints it calls (entries.ts), read only where the table is not made yet.
  catalog: () => Promise<CatalogOf>;
}
export const versionOf = (root: string): string => (JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string }).version;
export const filesIn = (directory: string): string[] => readdirSync(directory, { recursive: true, withFileTypes: true }).filter((each) => each.isFile()).map((each) => join(each.parentPath, each.name)).sort();

// `service`: another address in place of the service's, for the browser tests' stand-in only.
export async function pack({ root, name, about, names, catalog }: Extension, out = join(root, "dist"), service?: string): Promise<void> {
  rmSync(out, { recursive: true, force: true });
  const version = versionOf(root);
  // The table of endpoints and prices: made from the definitions, or as it was made where they are not (a source package).
  const made = join(root, "catalog.json");
  const table = existsSync(made) ? readFileSync(made, "utf8") : JSON.stringify(await catalog());
  const css = [join(shared, "src/panel.css"), join(root, "src/panel.css")].filter((file, at, all) => existsSync(file) && all.indexOf(file) === at).map((file) => readFileSync(file, "utf8"));
  for (const target of ["chromium", "firefox"] as const) {
    const directory = join(out, target);
    mkdirSync(join(directory, "icons"), { recursive: true });
    await build({
      entryPoints: { background: join(shared, "src/background.ts"), panel: join(root, "src/panel.ts") },
      outdir: directory,
      bundle: true,
      format: "esm",
      target: "es2022",
      // Readable: a store's reviewer reads it.
      minifySyntax: true,
      define: { __CATALOG__: table, __SERVICE__: JSON.stringify(service ?? "https://api.dataxapi.com"), __SOURCE__: JSON.stringify(about.source) },
      logLevel: "warning",
      // The names a bundler writes above each file go by where they are here, whoever builds it from wherever.
      absWorkingDir: resolve(shared, "../.."),
    });
    writeFileSync(join(directory, "panel.css"), css.join("\n"));
    cpSync(join(root, "src/panel.html"), join(directory, "panel.html"));
    cpSync(join(shared, "assets/fonts"), join(directory, "fonts"), { recursive: true });
    cpSync(join(root, "assets/mark.svg"), join(directory, "icons/mark.svg"));
    // Drawn from the mark by the pictures' script: one drawn anew could differ by a byte from one machine to the next.
    cpSync(join(root, "assets/icons"), join(directory, "icons"), { recursive: true });
    for (const [locale, each] of Object.entries(names)) {
      mkdirSync(join(directory, "_locales", locale), { recursive: true });
      writeFileSync(join(directory, "_locales", locale, "messages.json"), JSON.stringify({ name: { message: each.name }, description: { message: each.description } }, null, 2));
    }
    const own = manifestOf(target, { ...about, version }) as { host_permissions: string[]; content_security_policy: { extension_pages: string } };
    if (service) {
      own.host_permissions = [`${service}/*`];
      own.content_security_policy.extension_pages = own.content_security_policy.extension_pages.replace("https://api.dataxapi.com", service);
    }
    writeFileSync(join(directory, "manifest.json"), JSON.stringify(own, null, 2));
    if (!service) writeFileSync(join(out, `${name}-${target}-${version}.zip`), await zip(filesIn(directory).map((file) => [relative(directory, file), readFileSync(file)] as const)));
  }
}
export function sayPacked(root: string): void {
  for (const each of readdirSync(join(root, "dist")).filter((file) => file.endsWith(".zip"))) console.log(`dist/${each}  ${(readFileSync(join(root, "dist", each)).length / 1024).toFixed(0)} KB`);
}
