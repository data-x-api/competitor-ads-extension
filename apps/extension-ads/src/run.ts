// A job of this extension: the ads a brand has in the public ad libraries chosen. First who it is there, where a library
// has to be asked by a number of its own; then its ads, library by library, each a page at a time. Every request has a
// key of its own (pay.ts), so whatever stops a job, going on asks only for what is not there. What it may cost is
// exactly the requests it was started for.
import type { Item } from "@dataxapi/extension/api";
import { entry } from "@dataxapi/extension/catalog";
import type { Login } from "@dataxapi/extension/login";
import { drive, failed, HALTS, isFinal, pay, priceOf, together, type Paid, type Runner } from "@dataxapi/extension/pay";
import type { Params } from "@dataxapi/extension/platforms";
import { belongs, brandIn, registered, same, type Brand } from "./brand.js";
import { ASKS, daysOf, serves, type LibraryId } from "./libraries.js";

// What the person asked for.
export interface Ask {
  brand: Brand;
  libraries: LibraryId[];
  // How many ads of each library, at most.
  each: number;
  region?: string;
  // Of Meta: those that have stopped too.
  past: boolean;
}
// An advertiser a library has under that name: which one is the brand's is a guess that the person can put right.
export interface Candidate {
  library: "meta" | "google";
  id: string;
  name: string;
  // How well known it is there: likes of the page, or ads it has.
  size: number;
  region?: string;
  // Its page's address, which tells two pages of one name apart.
  handle?: string;
}
// One advertiser, site or name asked of one library.
export interface Source {
  key: string;
  library: LibraryId;
  capability: string;
  params: Params;
  pages: number;
  page: number;
  cursor?: string;
  // How it ended by itself: it has no more, the place it had got to is no longer known there, only other advertisers
  // come, or it cannot be asked for.
  ended?: "no_more" | "cut" | "others" | "refused";
  // Why its next page is not there. It is asked for again when the job is gone on with.
  failure?: string;
}
export interface Job extends Paid {
  ask: Ask;
  // Who it is there, once known; and which of those questions are answered.
  looked: string[];
  candidates: Candidate[];
  sources: Source[];
  rows: Item[];
  replyRows: Item[];
}
// What a new account may try with, in millionths of a dollar (definitions/money.ts, held to it by test/libraries.test.ts).
export const TRIAL = 100_000;
type Prices = Paid["prices"];
const call = (prices: Prices, capability: string): number => (prices[capability] ?? entry(capability).price).call;

// --- what it takes, and what it costs -------------------------------------------------------------------------------------
export const usable = ({ libraries, region }: Pick<Ask, "libraries" | "region">): LibraryId[] => libraries.filter((id) => serves(id, region));
const adsOf = (id: LibraryId, { past, region, brand }: Ask): string => ({ meta: past ? ASKS.metaPast : ASKS.metaNow, google: brand.domain ? ASKS.googleSite : ASKS.googleOne, tiktok: region ? ASKS.tiktokIn : ASKS.tiktok, linkedin: ASKS.linkedin })[id];
const pagesFor = (capability: string, ads: number): number => Math.ceil(ads / entry(capability).page!);
// The questions of who it is, by name.
export function lookups(ask: Ask): { name: string; capability: string }[] {
  const { brand } = ask;
  const wanted = usable(ask);
  return [
    ...(brand.page && !brand.meta ? [{ name: "page", capability: ASKS.page }] : []),
    ...(wanted.includes("meta") && !brand.meta && !brand.page ? [{ name: "meta", capability: ASKS.metaNames }] : []),
    ...(wanted.includes("google") && !brand.domain ? [{ name: "google", capability: ASKS.googleNames }] : []),
  ];
}
export const costOf = (prices: Prices, ask: Ask): number =>
  lookups(ask).reduce((sum, { capability }) => sum + call(prices, capability), 0) + usable(ask).reduce((sum, id) => sum + pagesFor(adsOf(id, ask), ask.each) * call(prices, adsOf(id, ask)), 0);
export const endpointsFor = (ask: Ask): string[] => [...new Set([...lookups(ask).map(({ capability }) => capability), ...usable(ask).map((id) => adsOf(id, ask))])];
// Without a name, Meta can be asked by its number; the others go by the name or the site.
export const nameless = (ask: Ask): boolean => !ask.brand.name.trim() && !ask.brand.page && usable(ask).some((id) => id !== "meta" && !(id === "google" && ask.brand.domain));

// --- making one, and asking for more of it --------------------------------------------------------------------------------------
export const starting = (mine: Login, ask: Ask, prices: Prices): Job => ({ id: crypto.randomUUID(), owner: mine.account!.keyId, prices, most: costOf(prices, ask), startedAt: Date.now(), state: "paused", spent: { list: 0, calls: 0 }, open: [], ask, looked: [], candidates: [], sources: [], rows: [], replyRows: [] });
// More is asked at the prices shown now, on top of what was agreed to before.
function onTop(job: Job, prices: Prices, cost: number): void {
  job.prices = prices;
  job.most += cost;
  job.state = "paused";
  delete job.finishedAt;
}
export const canGoOn = (job: Job): Source[] => job.sources.filter(({ cursor, ended }) => cursor !== undefined && !ended);
export const moreCost = (job: Job, prices: Prices, ads: number): number => canGoOn(job).reduce((sum, { capability }) => sum + pagesFor(capability, ads) * call(prices, capability), 0);
export function askMore(job: Job, prices: Prices, ads: number): void {
  onTop(job, prices, moreCost(job, prices, ads));
  for (const source of canGoOn(job)) source.pages += pagesFor(source.capability, ads);
}
// Advertisers whose name begins with the brand's and whose ads were not asked for, the best known first. Where the brand
// itself was not found, whoever the library gave for the name.
export const others = (job: Job): Candidate[] =>
  job.candidates
    .filter(({ library, id, name, size }) => !job.sources.some(({ key }) => key === `${library}:${id}`) && (!job.sources.some((source) => source.library === library) || (size > 0 && belongs(job.ask.brand.name, name))))
    .sort((a, b) => b.size - a.size);
const capabilityOf = (job: Job, library: "meta" | "google"): string => (library === "meta" ? adsOf("meta", job.ask) : ASKS.googleOne);
export const alsoCost = (job: Job, prices: Prices, some: readonly Candidate[]): number => some.reduce((sum, { library }) => sum + pagesFor(capabilityOf(job, library), job.ask.each) * call(prices, capabilityOf(job, library)), 0);
export function askAlso(job: Job, prices: Prices, some: readonly Candidate[]): void {
  onTop(job, prices, alsoCost(job, prices, some));
  for (const one of some) job.sources.push(sourceOf(job, one.library, `${one.library}:${one.id}`, capabilityOf(job, one.library), { id: one.id }));
}
const sourceOf = (job: Job, library: LibraryId, key: string, capability: string, params: Params): Source => ({ key, library, capability, params: { ...params, ...(job.ask.region ? { region: job.ask.region } : {}) }, pages: pagesFor(capability, job.ask.each), page: 1 });

// --- who it is there -----------------------------------------------------------------------------------------------------------
// The one of a library's advertisers taken for the brand: of Meta the page of exactly that name, of Google the company
// registered under it; of several the best known. None: nothing is asked for by a guess.
export function best(library: Candidate["library"], brand: string, all: readonly Candidate[]): Candidate | undefined {
  const fit = all.filter((each) => each.library === library && ((library === "meta" ? same : registered)(brand, each.name)));
  return [...fit].sort((a, b) => b.size - a.size)[0];
}
export const lookupsLeft = (job: Job): { name: string; capability: string }[] => lookups(job.ask).filter(({ name }) => !job.looked.includes(name));
// The ads of each library whose advertiser is known by now are lined up, once.
function lineUp(job: Job): void {
  const { ask } = job;
  const { brand } = ask;
  const add = (library: LibraryId, key: string, params: Params): void => {
    if (!job.sources.some((each) => each.key === key)) job.sources.push(sourceOf(job, library, key, adsOf(library, ask), params));
  };
  for (const library of usable(ask)) {
    if (library === "meta") {
      const id = brand.meta ?? best("meta", brand.name, job.candidates)?.id;
      if (id && !job.sources.some((each) => each.library === "meta")) add("meta", `meta:${id}`, { id });
    } else if (library === "google") {
      const id = brand.domain ? undefined : best("google", brand.name, job.candidates)?.id;
      if (brand.domain) add("google", "google", { domain: brand.domain });
      else if (id && !job.sources.some((each) => each.library === "google")) add("google", `google:${id}`, { id });
    } else if (brand.name) add(library, library, { advertiser: brand.name });
  }
}
const count = (value: unknown): number => (typeof value === "number" ? value : 0);
async function look(job: Job, runner: Runner<Job>): Promise<void> {
  const ask = async (name: string, capability: string, params: Params, brought: (items: Item[]) => void): Promise<void> => {
    try {
      await pay(job, runner, `who:${name}`, capability, params, priceOf(job, capability).call, ({ data }) => {
        brought(((data.items as Item[] | undefined) ?? [data.item ?? data]) as Item[]);
        job.looked.push(name);
        lineUp(job);
      });
    } catch (error) {
      const failure = failed(error);
      if (HALTS.includes(failure.code)) throw error;
      // Nobody of that address: that is an answer. Anything else is asked again when it is gone on with.
      if (isFinal(failure)) job.looked.push(name);
    }
    runner.show(job);
  };
  const { brand } = job.ask;
  // A Facebook page says its name, by which the others are asked unless the person gave one, and its number in Meta's
  // library.
  if (lookupsLeft(job).some(({ name }) => name === "page"))
    await ask("page", ASKS.page, brand.page!, ([page]) => {
      if (!brand.name && typeof page?.name === "string") brand.name = page.name;
      if (typeof page?.ext?.ad_library_id === "string") brand.meta = page.ext.ad_library_id;
      // Its site, where that is plainly the brand's: Google's library is surer by a site than by a name.
      const at = brandIn(String(page?.ext?.website ?? ""));
      if (!brand.domain && at?.domain && same(at.name, brand.name)) brand.domain = at.domain;
    });
  if (runner.stop.asked) return;
  // The page is nobody's: without a name there is nobody to ask the others for.
  if (!brand.name && job.looked.includes("page")) job.looked.push(...lookupsLeft(job).map(({ name }) => name));
  if (!brand.name) return lineUp(job);
  await Promise.all(
    lookupsLeft(job).map(({ name, capability }) =>
      name === "page"
        ? undefined
        : ask(name, capability, { query: brand.name, ...(name === "google" && job.ask.region ? { region: job.ask.region } : {}) }, (items) => {
            const library = name as Candidate["library"];
            for (const { id, name: called, region, ext } of items)
              if (typeof id === "string" && typeof called === "string" && !job.candidates.some((each) => each.id === id))
                job.candidates.push({ library, id, name: called, size: count(library === "meta" ? ext?.likes : ext?.ads_estimate), ...(typeof region === "string" ? { region } : {}), ...(typeof ext?.username === "string" ? { handle: ext.username } : {}) });
          }),
    ),
  );
  lineUp(job);
}

// --- running it ------------------------------------------------------------------------------------------------------------------
export const pagesLeft = ({ ended, pages, page }: Source): number => (ended ? 0 : Math.max(0, pages - page + 1));
export const sourcesLeft = (job: Job): Source[] => job.sources.filter((each) => pagesLeft(each) > 0);
export const run = (job: Job, runner: Runner<Job>): Promise<Job> =>
  drive(
    job,
    runner,
    async () => {
      for (const source of job.sources) delete source.failure;
      if (lookupsLeft(job).length > 0) await look(job, runner);
      else lineUp(job);
      const queue = sourcesLeft(job);
      await together(runner, queue.length, async () => {
        const source = queue.shift();
        if (!source) return false;
        await read(job, runner, source);
        return true;
      });
    },
    () => lookupsLeft(job).length === 0 && sourcesLeft(job).length === 0,
  );

// Whether a library is asked by a name, and gives whoever's ads fit it best.
const byName = (library: LibraryId): boolean => library === "tiktok" || library === "linkedin";
async function read(job: Job, runner: Runner<Job>, source: Source): Promise<void> {
  while (!runner.stop.asked && pagesLeft(source) > 0) {
    try {
      await pay(job, runner, `${source.key}:${source.page}`, source.capability, { ...source.params, ...(source.cursor ? { cursor: source.cursor } : {}) }, priceOf(job, source.capability).call, ({ data, page }) => {
        const items = (data.items ?? []) as Item[];
        const had = new Set(job.rows.map(({ library, id }) => `${library} ${id}`));
        for (const item of items) if (typeof item.id === "string" && !had.has(`${source.library} ${item.id}`)) job.rows.push({ ...item, library: source.library });
        source.page += 1;
        delete source.cursor;
        if (!page?.has_more || !page.next_cursor) source.ended = "no_more";
        // A page of others alone: those after it would be too.
        else if (byName(source.library) && !items.some((item) => belongs(job.ask.brand.name, String(item.advertiser?.name ?? "")))) source.ended = "others";
        else source.cursor = page.next_cursor;
      });
    } catch (error) {
      const failure = failed(error);
      if (HALTS.includes(failure.code)) throw error;
      // Where it had got to is kept there for an hour. Beginning anew would pay for its pages again.
      if (failure.code.startsWith("cursor_")) source.ended = "cut";
      else if (isFinal(failure)) source.ended = failure.code === "not_found" ? "no_more" : "refused";
      // One library that gives nothing just now keeps none of the others back.
      else source.failure = failure.code;
      runner.show(job);
      return;
    }
    runner.show(job);
  }
}

// --- what is there ---------------------------------------------------------------------------------------------------------------
const copyOf = (row: Item): string => `${row.library} ${row.advertiser?.name ?? ""} ${row.title ?? ""} ${row.text ?? ""}`;
const says = (row: Item): boolean => Boolean(row.title || row.text);
// Each ad with how many of that advertiser say word for word the same: what the screen and the files read.
export function adsIn(job: Job): Item[] {
  const alike = new Map<string, number>();
  for (const row of job.rows) if (says(row)) alike.set(copyOf(row), (alike.get(copyOf(row)) ?? 0) + 1);
  return job.rows.map((row) => ({ ...row, same: says(row) ? alike.get(copyOf(row))! : null }));
}
// One of each copy, the longest shown: what a person reads down.
export function oneOfEach(rows: readonly Item[]): Item[] {
  const kept = new Map<string, Item>();
  const order: string[] = [];
  for (const [at, row] of rows.entries()) {
    const key = says(row) ? copyOf(row) : `alone ${at}`;
    const before = kept.get(key);
    if (!before) order.push(key);
    if (!before || (daysOf(row) ?? 0) > (daysOf(before) ?? 0)) kept.set(key, row);
  }
  return order.map((key) => kept.get(key)!);
}
// Who the ads are of, library by library. `own`: taken for the brand, so ticked until the person says otherwise. Every
// ad Google gives for a site leads to that site, whoever pays for it.
export interface Group {
  key: string;
  library: LibraryId;
  name: string;
  count: number;
  own: boolean;
}
export const groupOf = (row: Item): string => `${row.library} ${row.advertiser?.name ?? ""}`;
export function groupsOf(job: Job): Group[] {
  const groups = new Map<string, Group>();
  for (const row of job.rows) {
    const key = groupOf(row);
    const name = String(row.advertiser?.name ?? "");
    const group = groups.get(key) ?? { key, library: row.library as LibraryId, name, count: 0, own: !byName(row.library as LibraryId) || belongs(job.ask.brand.name, name) };
    group.count += 1;
    groups.set(key, group);
  }
  const order = job.ask.libraries;
  return [...groups.values()].sort((a, b) => order.indexOf(a.library) - order.indexOf(b.library) || Number(b.own) - Number(a.own) || b.count - a.count);
}

// Why there is less than was asked for: said on the screen and in the files.
export interface Short {
  // Libraries that gave nothing just now; not charged, and asked again when gone on with.
  later: LibraryId[];
  // Not read yet, stopped by the person.
  left: LibraryId[];
  cut: LibraryId[];
  // Where nobody goes by that name, and where somebody of nearly that name is offered.
  nobody: LibraryId[];
  unsure: LibraryId[];
  // The Facebook page they were to be known by is not there.
  gone: LibraryId[];
  // Asked, and it has none.
  none: LibraryId[];
  // Only other advertisers came.
  others: LibraryId[];
  // Not asked: it has no ads of that country.
  elsewhere: LibraryId[];
}
export function shortOf(job: Job): Short | null {
  const wanted = usable(job.ask);
  const of = (id: LibraryId): Source[] => job.sources.filter(({ library }) => library === id);
  const rows = (id: LibraryId): Item[] => job.rows.filter(({ library }) => library === id);
  const waiting = (id: LibraryId): boolean => lookupsLeft(job).some(({ name }) => name === "page" || name === id);
  const later = wanted.filter((id) => of(id).some(({ failure }) => failure) || (of(id).length === 0 && waiting(id)));
  const settled = wanted.filter((id) => !later.includes(id));
  const known = groupsOf(job);
  const gone = job.ask.brand.page && !job.ask.brand.name && job.looked.includes("page") ? wanted : [];
  const without = settled.filter((id) => of(id).length === 0 && !gone.includes(id));
  const short: Short = {
    later,
    gone,
    left: settled.filter((id) => of(id).some((source) => pagesLeft(source) > 0)),
    cut: settled.filter((id) => of(id).some(({ ended }) => ended === "cut")),
    unsure: without.filter((id) => job.candidates.some(({ library }) => library === id)),
    nobody: without.filter((id) => !job.candidates.some(({ library }) => library === id)),
    none: settled.filter((id) => of(id).length > 0 && of(id).every((source) => pagesLeft(source) === 0) && rows(id).length === 0),
    others: settled.filter((id) => rows(id).length > 0 && !known.some(({ library, own }) => library === id && own)),
    elsewhere: job.ask.libraries.filter((id) => !wanted.includes(id)),
  };
  return Object.values(short).some((each) => each.length > 0) ? short : null;
}
