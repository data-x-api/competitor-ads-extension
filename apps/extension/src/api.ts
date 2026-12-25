// The one address the extension talks to: api.dataxapi.com. A key goes in one header of these requests and nowhere
// else: not in an address, a log or a message. Requests are paced as the account may send them, and "busy, ask again"
// is waited out here. A request that may cost and got no answer is not sent again here: pay.ts finds out first.
import { decimal, entry, micros, type Price } from "./catalog.js";
import type { Params } from "./platforms.js";

// Written by the build: a test build may name a stand-in.
declare const __SERVICE__: string | undefined;
export const SERVICE = typeof __SERVICE__ === "undefined" ? "https://api.dataxapi.com" : (__SERVICE__ ?? "https://api.dataxapi.com");
// What every request says it comes from: the label the usage figures are read by (X-Source).
// Each extension built from this directory has its own.
declare const __SOURCE__: string | undefined;
export const SOURCE = typeof __SOURCE__ === "undefined" ? "browser-extension" : (__SOURCE__ ?? "browser-extension");

export type Item = { [name: string]: any };
export interface ApiErrorBody {
  code: string;
  message?: string;
  message_zh?: string;
  request_id?: string;
  retry?: string;
  retry_after_seconds?: number | null;
  reason?: string;
  why?: string;
  charged?: boolean | null;
  amount?: string;
  required?: string;
  // Said here, not by the service: it was sent and may have been charged, or may yet be.
  unsure?: boolean;
  available?: string;
}
export class ApiError extends Error {
  constructor(readonly body: ApiErrorBody) {
    super(body.code);
  }
  get code(): string {
    return this.body.code;
  }
}

export interface Account {
  balance: number;
  // The service's ID of the key: what exports are kept under.
  keyId: string;
  // What is left of the key's own limits, the least of them; null: it has none. The endpoints it may call; null: any.
  budget: number | null;
  scopes: readonly string[] | null;
  prefix: string;
  keyName: string;
  perMinute: number;
  concurrent: number;
}
export interface Collected {
  collection_id: string;
  done: boolean;
  stopped: "items" | "no_more" | "max_spend" | "balance" | "time" | "failed" | "expired" | null;
  items_collected: number;
  charged: string;
  failure?: { code: string; detail?: ApiErrorBody };
}
export interface Reply {
  data: Item;
  page: Item | null;
  charged: number;
  // The answer of an earlier request under the same key, given again: `charged` is 0 whatever that one cost.
  replayed: boolean;
}
// What the service's record says of a key: its call, by its number, what that was charged, and why it failed.
export interface Standing {
  state: "free" | "in_progress" | "settled" | "failed" | "retryable" | "retry_refused";
  id: string | null;
  charged: number;
  error: string | null;
}
// A request that may cost: `sent`, it went out before and what became of it is not known; `may`, asked right before
// each sending, after every wait, and told whether it is out like that: what stands in the way of it, if anything does.
export interface Costly {
  sent: boolean;
  may: (out: boolean) => string | null;
}
export interface Link {
  device_code: string;
  verification_url: string;
  check_code: string;
  expires_in: number;
  interval: number;
}

export interface ApiOptions {
  key?: string;
  fetch?: typeof fetch;
  service?: string;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  // Goes on only while the computer is awake.
  ticks?: () => number;
}

const RETRIES = 4;
const TIMEOUT_MS = 100_000;

export class Api {
  readonly service: string;
  private readonly key: string | undefined;
  private readonly send: typeof fetch;
  readonly sleep: (ms: number) => Promise<void>;
  // The gap between two requests, by the account's rate; an account not topped up may send one a second.
  private gap = 1_050;
  concurrent = 2;
  private next = 0;
  private readonly now: () => number;
  private readonly ticks: () => number;
  // When the last answer came: by the service's clock, and by the two here.
  private heard: { at: number; now: number; ticks: number } | undefined;
  private readonly closed = new AbortController();

  constructor(options: ApiOptions = {}) {
    this.service = options.service ?? SERVICE;
    this.key = options.key;
    this.send = options.fetch ?? ((...given) => fetch(...given));
    this.sleep = options.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms)));
    this.now = options.now ?? (() => Date.now());
    this.ticks = options.ticks ?? (() => performance.now());
  }

  // Signed out, or another key put in its place: nothing more is sent with this one, and no answer is waited for.
  close(): void {
    this.closed.abort();
  }

  // What time it is at the service: by its last answer, and what has passed here since. Not known where the clock here
  // and the time awake do not agree about that: the computer slept, or its clock was set.
  time(): number | undefined {
    if (!this.heard) return undefined;
    const passed = this.now() - this.heard.now;
    return Math.abs(passed - (this.ticks() - this.heard.ticks)) < 60_000 ? this.heard.at + passed : undefined;
  }

  private async paced(): Promise<void> {
    const now = this.now();
    const at = Math.max(now, this.next);
    this.next = at + this.gap;
    if (at > now) await this.sleep(at - now);
  }

  // One request and its answer's body. Throws ApiError with the service's own error, or `network` where none arrived.
  private async ask(method: "GET" | "POST", path: string, options: { query?: Params; body?: unknown; headers?: { [name: string]: string }; once?: true | "unsure"; costly?: Costly | undefined; free?: boolean } = {}): Promise<Item> {
    const query = new URLSearchParams(options.query ?? {}).toString();
    const headers: { [name: string]: string } = { ...(this.key ? { Authorization: `Bearer ${this.key}` } : {}), "X-Source": SOURCE, ...(options.body === undefined ? {} : { "Content-Type": "application/json" }), ...options.headers };
    let unsure = false;
    const { sent = false, may } = options.costly ?? {};
    for (let attempt = 1; ; attempt += 1) {
      if (!options.free) await this.paced();
      const barred = this.closed.signal.aborted ? "signed_out" : may?.(sent || unsure);
      if (barred) throw new ApiError({ code: barred, charged: false, unsure: sent || unsure });
      let body: Item | undefined;
      try {
        const answer = await this.send(`${this.service}${path}${query ? `?${query}` : ""}`, { method, headers, credentials: "omit", cache: "no-store", signal: AbortSignal.any([AbortSignal.timeout(TIMEOUT_MS), this.closed.signal]), ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }) });
        const at = Date.parse(answer.headers.get("date") ?? "");
        if (at) this.heard = { at, now: this.now(), ticks: this.ticks() };
        body = (await answer.json()) as Item;
      } catch {
        // No answer, or none that can be read.
      }
      if (body?.code === "ok") return body;
      const said = body && typeof body.code === "string" ? (body as ApiErrorBody) : undefined;
      if (typeof said?.charged !== "boolean" || said.retry === "same_key") unsure = true;
      const error = new ApiError({ ...(said ?? { code: "network" }), unsure });
      // As the service says: again as often as it takes, once, or not at all.
      const most = !said || said.retry === "yes" || said.retry === "same_key" ? RETRIES : said.retry === "once" ? 2 : 1;
      const wait = said?.retry_after_seconds ?? (said?.retry === "once" || said?.retry === "same_key" ? 5 : 0);
      // `once`: by its caller's choice not even that; "unsure": not without finding out what became of it.
      if (options.once === true || (options.once === "unsure" && unsure) || attempt >= most || wait > 30 || ["capability_paused", "cost_cap_exceeded", "uncharged_cost_limit"].includes(error.code)) throw error;
      await this.sleep(Math.max(wait * 1_000, 1_000 * attempt));
    }
  }

  async account(): Promise<Account> {
    const { data } = await this.ask("GET", "/v1/account");
    const { balance, key, rate } = data;
    this.gap = Math.ceil(60_000 / Math.max(1, rate.per_minute)) + 50;
    this.concurrent = Math.max(1, Math.min(4, rate.concurrent - 1 || 1));
    const left = Object.values((key?.budget ?? {}) as { [span: string]: { remaining: string | null } }).flatMap(({ remaining }) => (remaining === null ? [] : [micros(remaining)]));
    return { keyId: key?.id ?? "", budget: left.length > 0 ? Math.min(...left) : null, scopes: key?.scopes ?? null, balance: micros(balance), prefix: key?.prefix ?? "", keyName: key?.name ?? "", perMinute: rate.per_minute, concurrent: rate.concurrent };
  }

  // The prices in force of these endpoints, from the public catalog; one that cannot be read is left out, and the
  // table packed with the extension stands for it.
  async prices(capabilities: readonly string[]): Promise<{ [capability: string]: Price }> {
    const read = async (id: string): Promise<[string, Price] | null> => {
      try {
        const { data } = await this.ask("GET", `/v1/catalog/capabilities/${id}`, { once: true, free: true });
        const found = data.capability;
        const status = data.live?.status;
        if (!found?.pricing) return null;
        return [id, { call: micros(found.pricing.price), minute: micros(found.pricing.per_minute), ...((typeof status === "string" ? status : status?.[id]) === "paused" ? { paused: true } : {}) }];
      } catch {
        return null;
      }
    };
    return Object.fromEntries((await Promise.all([...new Set(capabilities)].map(read))).filter((each) => each !== null));
  }

  // One call of an endpoint: its answer's data and what it was charged. `cap`: refused before anything runs if it
  // could cost more.
  async call(capability: string, params: Params, options: { cap: number; key: string } & Costly): Promise<Reply> {
    const { path, method } = entry(capability);
    const given = { ...params, view: "full" };
    const body = await this.ask(method, path, { ...(method === "GET" ? { query: given } : { body: given }), headers: { "Idempotency-Key": options.key, "X-Max-Price": decimal(options.cap) }, once: "unsure", costly: options });
    return { data: body.data, page: body.page ?? null, charged: micros(body.meta?.billing?.amount), replayed: body.meta?.replayed === true };
  }
  // What became of a request sent under this key, and what it was charged. Free, and it starts nothing.
  async lookup(key: string): Promise<Standing> {
    const { data } = await this.ask("GET", "/v1/calls", { query: { idempotency_key: key } });
    return { state: data.state, id: data.request_id ?? null, charged: micros(data.charged), error: data.error_code ?? null };
  }
  // What a call that was charged for brought, by its number: free, and never a new call.
  async result(id: string): Promise<Reply> {
    const body = await this.ask("GET", `/v1/calls/${id}/result`, { query: { view: "full" } });
    return { data: body.data, page: body.page ?? null, charged: 0, replayed: true };
  }

  async collect(asked: { capability: string; params: Params; items: number; max: number; id: string | undefined; key: string; costly: Costly | undefined }): Promise<Collected> {
    const { data } = await this.ask("POST", "/v1/collect", {
      // Only the IDs come back while it runs; the items are read whole once it stops.
      body: { capability: asked.capability, params: { ...asked.params, fields: ["id"] }, items: asked.items, max_spend: decimal(asked.max), ...(asked.id ? { collection_id: asked.id } : {}) },
      headers: asked.id ? {} : { "Idempotency-Key": asked.key },
      costly: asked.costly,
    });
    return data as Collected;
  }

  // The items a collection holds from this one on, some hundreds at a time: free, and there for 24 hours.
  async collected(id: string, offset: number): Promise<{ items: Item[]; next: number | null }> {
    const { data } = await this.ask("GET", `/v1/collections/${id}`, { query: { view: "full", limit: "500", offset: String(offset) } });
    return { items: data.items, next: data.next_offset ?? null };
  }

  // --- signing in: the same link a command line signs in by; the page it opens speaks of an extension by this name ----
  async startLink(): Promise<Link> {
    return (await this.ask("POST", "/cli/link", { body: { client: "browser-extension" }, once: true, free: true })).data as Link;
  }
  // The key once the person has approved; null while they have not. Throws once the link is over.
  async linked(code: string): Promise<string | null> {
    const { data } = await this.ask("POST", "/cli/link/token", { body: { device_code: code }, once: true, free: true });
    return data.status === "approved" && typeof data.key === "string" ? data.key : null;
  }
}
