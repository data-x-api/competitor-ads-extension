// What the extension knows of each endpoint: where it is, which parameters it takes, how many items a page gives and
// what a call costs. The build writes it from the definitions (scripts/catalog.ts, public facts only); the price is
// read again from the public catalog before a job is offered (Api.prices), so a price that changed since the
// extension was packed is the one shown and charged.
export interface Entry {
  id: string;
  path: string;
  method: "GET" | "POST";
  takes: readonly string[];
  // Items a page usually gives; absent where a call gives one thing.
  page?: number;
  price: Price;
}
export interface Price {
  // In millionths of a dollar: a call, and each minute recognised on top (video to text).
  call: number;
  minute: number;
  paused?: boolean;
}
export type CatalogOf = { readonly [capability: string]: Entry };

declare const __CATALOG__: CatalogOf | undefined;
let entries: CatalogOf = typeof __CATALOG__ === "undefined" ? {} : (__CATALOG__ ?? {});
// The tests bring the build's own table.
export const setCatalog = (given: CatalogOf): void => {
  entries = given;
};
export const entry = (id: string): Entry => {
  const found = entries[id];
  if (!found) throw new Error(`${id} is not in the extension's catalog`);
  return found;
};

export const micros = (dollars: string | number | null | undefined): number => Math.round(Number(dollars ?? 0) * 1_000_000);
// An amount as text: cents at two decimals, anything finer with as many as it needs, never rounded under itself.
export const money = (amount: number): string => {
  const text = (amount / 1_000_000).toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  const [whole, part = ""] = text.split(".");
  return `$${whole}.${part.padEnd(2, "0")}`;
};
export const decimal = (amount: number): string => (amount / 1_000_000).toFixed(6).replace(/\.?0+$/, "");
