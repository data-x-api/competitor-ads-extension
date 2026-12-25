// Paying for what is fetched, the same for every extension built from this directory. The state is one plain record
// (Paid, which each extension's own job adds to), and money and record move together:
//
//   before   a request that may cost is written down as open (its key, its most, when) and that is on the disk before
//            it is sent. If it cannot be written, it is not sent, and the job is over.
//   after    what the answer cost and what it delivered are written in one step.
//   no answer   the service's record of the key is asked first, which is free. Charged: the saved result is read by
//            its number, never bought again. Nothing there: the same key is sent once more, if it is surely still
//            good. Neither: the job is over, and the request stays open, as an amount that is not confirmed.
//
// A part of a job has one key for good, so whatever stops the job, going on cannot buy that part twice.
import { ApiError, type Api, type ApiErrorBody, type Costly, type Reply } from "./api.js";
import { entry, type Price } from "./catalog.js";
import type { Login } from "./login.js";
import type { Params } from "./platforms.js";

export interface Open {
  // What it is for, the key it was sent under, the most it may cost, and when it was first sent, by the service's clock.
  name: string;
  key: string;
  cap: number;
  at: number;
}
export interface Paid {
  id: string;
  // The key it is run and paid with (the service's ID of it): no other goes on with it or sees it.
  owner: string;
  // The most it may cost, in millionths of a dollar: what the person was shown.
  most: number;
  prices: { readonly [capability: string]: Price };
  startedAt: number;
  finishedAt?: number;
  // `paused` can be gone on with; `done` is over, whole or not: nothing is sent for it again.
  state: "running" | "paused" | "done";
  // Why it is not running, where the person or an error stopped it.
  stopped?: true;
  failure?: ApiErrorBody;
  // Confirmed: the list's own total beside everything else's. What is open is not in here.
  spent: { list: number; calls: number };
  open: Open[];
  // Paid for and never had, by name, and why: a part is not bought a second time.
  lost?: { [name: string]: string };
}
// What it cost, as the screen and every file say it: confirmed, and the most that requests with no known outcome may
// have cost on top. What the service says it did not charge for is in neither.
export const spentOf = (job: Paid): number => job.spent.list + job.spent.calls;
export const heldOf = (job: Paid): number => job.open.reduce((sum, each) => sum + each.cap, 0);

export interface Runner<J extends Paid> {
  login: Login;
  // Written to the disk before it returns; it throws when it cannot be.
  save: (job: J) => Promise<void>;
  show: (job: J) => void;
  stop: { asked: boolean };
}
export const failed = (error: unknown): ApiErrorBody => (error instanceof ApiError ? error.body : { code: "unknown" });
export const priceOf = (job: Paid, capability: string): Price => job.prices[capability] ?? entry(capability).price;
// What concerns the whole job, not one comment or one video of it.
export const HALTS = ["insufficient_balance", "key_budget_exceeded", "key_scope_denied", "unauthorized", "account_suspended", "network", "rate_limited", "cost_cap_exceeded", "uncharged_cost_limit", "storage", "signed_out", "unsure", "expired", "unknown"];
// Asked again, the answer would be the same.
const FINAL = ["not_found", "invalid_params", "request_not_served", "result_expired", "result_not_found", "declined"];
export const isFinal = (error: ApiErrorBody | undefined): boolean => FINAL.includes(error?.code ?? "") && error?.why !== "job_gone";

// Does the work of a job from where it stands, and says how that ended. `finished`: nothing of it is left to do.
export async function drive<J extends Paid>(job: J, runner: Runner<J>, work: () => Promise<void>, finished: () => boolean): Promise<J> {
  const { login, show, stop } = runner;
  // One account in three places: the one shown, the one that pays, the one the export is kept under.
  if (job.state === "done" || login.account?.keyId !== job.owner) return job;
  job.state = "running";
  delete job.stopped;
  delete job.failure;
  try {
    await save(job, runner);
    show(job);
    await work();
  } catch (error) {
    job.failure ??= failed(error);
  }
  const { failure } = job;
  const over = failure ? ["storage", "expired"].includes(failure.code) || isFinal(failure) : finished();
  job.state = over ? "done" : "paused";
  if (!over && !failure && stop.asked) job.stopped = true;
  if (over) job.finishedAt = Date.now();
  // What it delivered is in memory still, and can be downloaded, if this last writing fails; it is over then too.
  await save(job, runner).catch(() => void (job.state = "done"));
  show(job);
  return job;
}

// A disk that does not take it ends the job for good: nothing is sent that cannot be written down.
export async function save<J extends Paid>(job: J, runner: Runner<J>): Promise<void> {
  try {
    await runner.save(job);
  } catch {
    job.failure = { code: "storage" };
    throw new ApiError(job.failure);
  }
}

// As many at a time as the account may send. The first error that concerns them all is the last thing begun; what is
// under way is waited for, since it is paid for.
export async function together<J extends Paid>(runner: Runner<J>, most: number, work: () => Promise<boolean>): Promise<void> {
  let halted: unknown;
  const worker = async (): Promise<void> => {
    while (!runner.stop.asked && !halted) {
      try {
        if (!(await work())) return;
      } catch (error) {
        halted ??= error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(runner.login.api.concurrent, Math.max(1, most)) }, worker));
  if (halted) throw halted;
}

// How long the service knows a call's key, and goes on with a collection by the key that opened it: 24 hours and one
// hour, a little under each, counted by the service's own clock. Where that cannot be told, it is over.
export const LIST = "list";
const fresh = (open: Open, api: Api): boolean => (api.time() ?? Infinity) - open.at < (open.name === LIST ? 55 * 60_000 : 23 * 3_600_000);
// Asks what time it is there, where it is not known: free.
export const timed = async (api: Api): Promise<unknown> => api.time() ?? api.account();
// Written down before it is sent.
export async function opened<J extends Paid>(job: J, runner: Runner<J>, name: string, cap: number): Promise<Open> {
  const open: Open = { name, key: `${job.id}:${name}`, cap, at: runner.login.api.time() ?? 0 };
  job.open.push(open);
  try {
    await save(job, runner);
  } catch (error) {
    closed(job, open);
    throw error;
  }
  return open;
}
export const closed = (job: Paid, open: Open): void => void (job.open = job.open.filter((each) => each !== open));
// Asked right before each sending, after whatever was waited for: what may have been charged goes out again only while
// its key is good, and nothing goes out once the disk has failed.
export const costly = <J extends Paid>(job: J, runner: Runner<J>, open: Open, sent: boolean): Costly => ({ sent, may: (out) => (job.failure ? job.failure.code : out && !fresh(open, runner.login.api) ? "expired" : null) });

// One request that may cost, and what its answer brings (`take`), written as one step. Throws the service's error, its
// cost already counted.
export async function pay<J extends Paid>(job: J, runner: Runner<J>, name: string, capability: string, params: Params, cap: number, take: (reply: Reply) => void): Promise<void> {
  const { api } = runner.login;
  if (job.lost?.[name]) throw new ApiError({ code: job.lost[name] });
  await timed(api);
  // Looked at and written down with nothing waited for between: others are asking for a share of the same most.
  const before = job.open.find((each) => each.name === name);
  if (!before && spentOf(job) + heldOf(job) + cap > job.most) throw new ApiError({ code: "over_most" });
  const open = before ?? (await opened(job, runner, name, cap));
  // Its outcome is known: what it cost is counted, once, beside what it brought or why it brought nothing.
  const settled = async (charged: number, brought: Reply | string): Promise<void> => {
    closed(job, open);
    job.spent.calls += charged;
    if (typeof brought !== "string") take(brought);
    else if (charged > 0) job.lost = { ...job.lost, [name]: brought };
    await save(job, runner);
  };
  for (let sent = before !== undefined, turn = 0; turn < 6; turn += 1) {
    if (sent) {
      const was = await api.lookup(open.key);
      if (was.state === "in_progress") {
        await api.sleep(5_000);
        continue;
      }
      if (was.state === "failed") {
        const code = was.error ?? "not_found";
        await settled(was.charged, code);
        throw new ApiError({ code });
      }
      if (was.state === "settled") {
        let reply;
        try {
          reply = await api.result(was.id!);
        } catch (error) {
          // Paid for, and no longer kept.
          if (isFinal(failed(error))) await settled(was.charged, failed(error).code);
          throw error;
        }
        return settled(was.charged, reply);
      }
    }
    let reply: Reply | undefined;
    try {
      reply = await api.call(capability, params, { cap: open.cap, key: open.key, ...costly(job, runner, open, sent) });
    } catch (error) {
      const failure = failed(error);
      if (failure.unsure && (failure.code === "expired" || job.failure)) throw error;
      if (!failure.unsure) {
        await settled(failure.charged ? Math.round(Number(failure.amount ?? 0) * 1_000_000) : 0, failure.code);
        throw error;
      }
    }
    // An answer given again does not say what it cost: the record does.
    if (reply && !reply.replayed) return settled(reply.charged, reply);
    sent = true;
  }
  throw new ApiError({ code: "unsure" });
}
