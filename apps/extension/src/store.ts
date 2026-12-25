// What stays on this computer: that the person agreed and the key (extension storage), and the exports (IndexedDB).
// Nothing of it is synced or sent anywhere. An export belongs to the key it was paid with and is shown to no other.
// Every writing of one is a transaction that is on the disk when it returns (pay.ts relies on that), and holds its
// rows as they come, a lot at a time, beside the record of the job. One window at a time uses it (shell.ts).
import { browser } from "./browser.js";
import type { Item } from "./api.js";
import type { Paid } from "./pay.js";

// What a job has to have to be kept: every extension's own adds to it.
export interface Kept extends Paid {
  rows: Item[];
  replyRows: Item[];
}

// Which wording was agreed to: one that names more (2: the words of a search) is asked anew.
const WORDING = 2;
export const hasAgreed = async (): Promise<boolean> => (await browser.storage.local.get("agreed")).agreed === WORDING;
export const keepAgreed = (): Promise<void> => browser.storage.local.set({ agreed: WORDING });
export const forgetAgreed = (): Promise<void> => browser.storage.local.remove("agreed");
export const keptKey = async (): Promise<string | undefined> => (await browser.storage.local.get("key")).key;
export const keepKey = (key: string): Promise<void> => browser.storage.local.set({ key });
export const forgetKey = (): Promise<void> => browser.storage.local.remove("key");

// The last ten, for a week, whoever's they are.
const MOST = 10;
const WEEK = 7 * 86_400_000;

type Rows = "rows" | "replyRows";
interface Part {
  job: string;
  of: Rows;
  from: number;
  items: Item[];
}
const request = <T>(asked: IDBRequest<T>): Promise<T> =>
  new Promise((done, failed) => {
    asked.onsuccess = () => done(asked.result);
    asked.onerror = () => failed(asked.error);
  });
let opened: Promise<IDBDatabase> | undefined;
const database = (): Promise<IDBDatabase> =>
  (opened ??= (() => {
    const asked = indexedDB.open("dataxapi", 1);
    asked.onupgradeneeded = () => {
      asked.result.createObjectStore("jobs", { keyPath: "id" });
      asked.result.createObjectStore("parts", { keyPath: ["job", "of", "from"] });
    };
    return request(asked);
  })());
async function write(does: (jobs: IDBObjectStore, parts: IDBObjectStore) => void): Promise<void> {
  const at = (await database()).transaction(["jobs", "parts"], "readwrite", { durability: "strict" });
  const over = new Promise<void>((done, failed) => {
    at.oncomplete = () => done();
    at.onerror = at.onabort = () => failed(at.error);
  });
  does(at.objectStore("jobs"), at.objectStore("parts"));
  return over;
}
const partsOf = (id: string): IDBKeyRange => IDBKeyRange.bound([id], [id, []]);

// How many rows of a job are written already: they are only ever added to. The record says how many there are.
type Sizes = { [of in Rows]: number };
const written = new WeakMap<Kept, Sizes>();
let writing: Promise<unknown> = Promise.resolve();
// One after another, each with the job as it stands when its turn comes, so none puts an older state over a newer.
export function keepJob(job: Kept): Promise<void> {
  const done = writing.then(async () => {
    const had = written.get(job) ?? { rows: 0, replyRows: 0 };
    const { rows, replyRows, ...record } = job;
    const sizes = { rows: rows.length, replyRows: replyRows.length };
    await write((jobs, parts) => {
      jobs.put({ ...record, sizes });
      for (const [of, items] of [["rows", rows], ["replyRows", replyRows]] as const) if (items.length > had[of]) parts.put({ job: job.id, of, from: had[of], items: items.slice(had[of]) } satisfies Part);
    });
    written.set(job, sizes);
  });
  writing = done.catch(() => undefined);
  return done;
}
async function whole<J extends Kept>({ sizes, ...record }: J & { sizes: Sizes }): Promise<J> {
  const parts = (await request((await database()).transaction("parts").objectStore("parts").getAll(partsOf(record.id)))) as Part[];
  const of = (name: Rows): Item[] => parts.filter((each) => each.of === name).sort((a, b) => a.from - b.from).flatMap(({ items }) => items);
  const job = { ...record, rows: of("rows"), replyRows: of("replyRows") } as unknown as J;
  // Cut off with its panel.
  if (job.state === "running") job.state = "paused";
  // Some of it is no longer on the disk: it is not added to, and how much is missing is said (shortOf).
  if (job.rows.length !== sizes.rows || job.replyRows.length !== sizes.replyRows) job.state = "done";
  written.set(job, sizes);
  return job;
}
// This key's, newest first; what is past its time goes, for every key.
export async function keptJobs<J extends Kept>(owner: string): Promise<J[]> {
  await writing;
  const all = ((await request((await database()).transaction("jobs").objectStore("jobs").getAll())) as (J & { sizes: Sizes })[]).sort((a, b) => b.startedAt - a.startedAt);
  const recent = all.slice(0, MOST).filter((job) => Date.now() - job.startedAt < WEEK);
  for (const job of all) if (!recent.includes(job)) await forgetJob(job.id);
  return Promise.all(recent.filter((job) => job.owner === owner).map((job) => whole<J>(job)));
}
export async function forgetJob(id: string): Promise<void> {
  await write((jobs, parts) => {
    jobs.delete(id);
    parts.delete(partsOf(id));
  });
}
