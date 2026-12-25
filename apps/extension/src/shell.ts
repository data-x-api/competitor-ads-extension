// What stands around every extension's own screens, the same for each built from this directory: what is used is agreed
// to first, signing in, the account, the jobs run before, and one job running at a time. One screen at a time, drawn
// anew from the state here whenever it changes; one window at a time: the panel of another one holds back until this one
// is closed (start). An extension brings its two screens (what it offers, and a job of its own) and its words.
import { consoleUrl, legalUrl, SITE_ORIGIN } from "@dataxapi/definitions/urls";
import { Api, ApiError, SOURCE, type ApiErrorBody, type Link } from "./api.js";
import { browser, clickKey, type Click } from "./browser.js";
import { money } from "./catalog.js";
import { approved, askLink, drop, login, refresh, resume, signIn, signOut, type Login } from "./login.js";
import type { Runner } from "./pay.js";
import { when, type Lang } from "./sheet.js";
import { forgetAgreed, forgetJob, hasAgreed, keepAgreed, keepJob, keptJobs, keptKey, type Kept } from "./store.js";
import { sayError, type SharedWords } from "./words.js";

export const lang: Lang = browser.i18n.getUILanguage().toLowerCase().startsWith("zh") ? "zh" : "en";
export const site = (path: string): string => `${SITE_ORIGIN}${path}?ref=${SOURCE}`;

// --- making elements -----------------------------------------------------------------------------------------------------
export type Child = Node | string | null | undefined | false;
export type Props = { class?: string; type?: string; value?: string; checked?: boolean; disabled?: boolean; selected?: boolean; href?: string; pressed?: boolean; label?: string; hint?: string; open?: boolean; id?: string; rows?: number; inputMode?: string; on?: { [event: string]: (event: Event) => void } };
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  const { on = {}, pressed, label, hint, href, class: name, ...rest } = props ?? {};
  Object.assign(node, rest);
  if (name) node.className = name;
  if (tag === "button" && !rest.type) (node as HTMLButtonElement).type = "button";
  if (pressed !== undefined) node.setAttribute("aria-pressed", String(pressed));
  if (label) node.setAttribute("aria-label", label);
  if (hint) node.setAttribute("placeholder", hint);
  if (href) Object.assign(node, { href, target: "_blank", rel: "noopener" });
  for (const [event, listener] of Object.entries(on)) node.addEventListener(event, listener);
  node.append(...children.filter((child): child is Node | string => child !== null && child !== undefined && child !== false && child !== ""));
  return node;
}
export const click = (does: () => unknown): { [event: string]: (event: Event) => void } => ({ click: () => void does() });
export const button = (text: string, does: () => unknown, props: Props = {}): HTMLButtonElement => h("button", { class: "btn", ...props, on: click(does) }, text);
export const el = <E extends HTMLElement>(id: string): E => document.getElementById(id) as E;
// A balance to the cent, never said higher than it is.
export const cents = (amount: number): string => money(Math.floor(amount / 10_000) * 10_000);
// What a button says for a moment after it did something.
export function flash(made: HTMLButtonElement, said: string, back: string): void {
  made.textContent = said;
  setTimeout(() => (made.textContent = back), 1_600);
}
export function download(content: string | Uint8Array, type: string, name: string): void {
  const url = URL.createObjectURL(new Blob([content as BlobPart], { type }));
  const anchor = h("a", { href: url });
  anchor.removeAttribute("target");
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// --- an extension's own part ------------------------------------------------------------------------------------------------
export interface Own<J extends Kept> {
  // `consent`: what is used and why, a line each.
  words: SharedWords & { consent: [string, string][] };
  home: () => Child[];
  job: (now: J) => Child[];
  // What a job is called in the list of those before.
  heading: (job: J) => string;
  // The address of the page the person clicked the icon on: said once a click.
  handed: (url: string) => void;
  // Somebody signed in or out: what is offered may be read anew.
  renewed?: () => void;
  // After each drawing: what the extension has outside the screen itself.
  drawn?: (view: View, running: boolean) => void;
}
export type View = "busy" | "consent" | "home" | "signin" | "account" | "job";
export interface Shell<J extends Kept> {
  // What needs no key: the prices, and signing in.
  open: Api;
  view: () => View;
  draw: () => void;
  home: () => void;
  // Says it above the screen that shows; empty: nothing is said.
  say: (text: string) => void;
  notice: () => HTMLElement | null;
  recent: () => HTMLElement | null;
  running: () => boolean;
  stopping: () => boolean;
  stop: () => void;
  go: (job: J, work: (job: J, runner: Runner<J>) => Promise<unknown>) => Promise<void>;
  // Whether a job can be paid for and may be run by this key: what stands in the way is said, and nothing is sent.
  // Not signed in: that screen opens.
  allowed: (least: number, needs: readonly string[]) => Promise<Login | null>;
  // The address of the page now open, handed over as a click on the icon would; false: the browser does not say.
  readPage: () => Promise<boolean>;
  start: () => Promise<void>;
}

export function shell<J extends Kept>(own: Own<J>): Shell<J> {
  const t = own.words;
  const open = new Api();
  // "busy" while the panel of another window is open. "consent" until the person has agreed to what is used: before
  // that no address is read and nothing is sent.
  let view: View = "busy";
  let job: J | undefined;
  let stop = { asked: false };
  let running = false;
  let recent: J[] = [];
  let link: (Link & { until: number; url: string }) | undefined;
  let notice = "";
  // Where what the notice says can be put right.
  let remedy: { of: string; page: "billing" | "keys" } | undefined;
  let windowId = -1;
  const say = (error: ApiErrorBody | { code: string }): string => sayError(t, lang, error);

  function draw(): void {
    const mine = login();
    const pill = el<HTMLButtonElement>("account");
    pill.hidden = view === "busy" || view === "consent" || (!mine && view === "signin");
    pill.textContent = !mine ? t.enter : mine.account ? t.balance(cents(mine.account.balance)) : t.account;
    const screens: { [name in View]: () => Child[] } = { busy, consent, home: own.home, signin, account, job: () => (job ? own.job(job) : own.home()) };
    el("main").replaceChildren(...screens[view]().filter((each): each is Node => Boolean(each)));
    own.drawn?.(view, running);
  }
  const busy = (): Child[] => [h("section", { class: "empty" }, h("h2", null, t.busyTitle), h("p", { class: "mut" }, t.busyText))];
  const noticeView = (): HTMLElement | null => (notice ? h("div", { class: "note" }, notice, remedy?.of === notice ? h("span", null, " ", h("a", { href: site(consoleUrl(remedy.page, lang)) }, remedy.page === "billing" ? t.topUp : t.keyLimit)) : null) : null);
  function home(): void {
    notice = "";
    job = undefined;
    view = "home";
    draw();
  }

  // --- what is used, before anything is ---
  const consent = (): Child[] => [
    h("section", { class: "empty consent" }, h("h2", null, t.consentTitle), h("dl", null, ...t.consent.flatMap(([what, how]) => [h("dt", null, what), h("dd", null, how)]))),
    button(t.consentYes, agree, { class: "btn wide" }),
    h("p", { class: "small mut" }, t.consentMore, h("a", { href: site(legalUrl("privacy", lang)) }, t.privacy)),
  ];
  async function agree(): Promise<void> {
    await keepAgreed();
    await enter();
    await readPage();
  }
  // The address is there only while the click on the toolbar still holds for this tab: the browser says nothing otherwise.
  async function readPage(): Promise<boolean> {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url || !/^https?:/.test(tab.url)) return false;
    clicked({ url: tab.url, at: Date.now() });
    return true;
  }
  function clicked(given: Click | undefined): void {
    if (!given) return;
    // Read once; the address as the browser had it is not kept.
    void browser.storage.session.remove(clickKey(windowId));
    if (running) return;
    notice = "";
    job = undefined;
    view = "home";
    own.handed(/^https?:/.test(given.url) ? given.url : "");
    draw();
  }

  // --- a job ---
  async function allowed(least: number, needs: readonly string[]): Promise<Login | null> {
    const mine = login();
    if (!mine) {
      view = "signin";
      notice = "";
      draw();
      return null;
    }
    notice = "";
    if (!mine.account || mine.account.balance < least || (mine.account.budget !== null && mine.account.budget < least)) await look(mine);
    if (login() !== mine) return null;
    const { account: now } = mine;
    if (!now) notice = t.errors.network!;
    else if (needs.some((id) => now.scopes && !now.scopes.includes(id))) notice = t.errors.key_scope_denied!;
    else if (now.balance < least) notice = t.lowBalance(money(least), money(now.balance));
    else if (now.budget !== null && now.budget < least) notice = t.errors.key_budget_exceeded!;
    else return mine;
    if (now) remedy = { of: notice, page: now.balance < least ? "billing" : "keys" };
    return null;
  }
  async function go(which: J, work: (job: J, runner: Runner<J>) => Promise<unknown>): Promise<void> {
    const mine = login();
    if (running || !mine) return;
    running = true;
    stop = { asked: false };
    notice = "";
    view = "job";
    job = which;
    await work(which, { login: mine, stop, save: keepJob, show: () => void (view === "job" && job === which && draw()) });
    running = false;
    // Signed out while it ran: what it paid for is kept for that account, and is not to be seen by the next.
    if (login() !== mine) return;
    if (which.failure?.code === "unauthorized") return leaveKey(t.errors.unauthorized!);
    await look(mine);
    draw();
  }
  function recentView(): HTMLElement | null {
    if (recent.length === 0) return null;
    const clear = async (): Promise<void> => {
      for (const { id } of recent) await forgetJob(id);
      recent = [];
      draw();
    };
    const line = (each: J): HTMLElement =>
      h(
        "li",
        null,
        h("span", { class: "t" }, own.heading(each)),
        h("small", null, `${when(new Date(each.startedAt).toISOString())}${each.state === "paused" ? ` · ${t.unfinished}` : ""}${each.open.length > 0 ? ` · ${t.unsettled}` : ""}`),
        button(t.open, () => ((job = each), (notice = ""), (view = "job"), draw()), { class: "text" }),
      );
    return h("section", { class: "card" }, h("div", { class: "row" }, h("h3", null, t.recent), button(t.clear, clear, { class: "text plain" })), h("ul", { class: "list recent" }, ...recent.map(line)), h("p", { class: "small mut" }, t.recentNote));
  }

  // --- signing in ---
  function signin(): Child[] {
    if (link) {
      const { check_code: code, url } = link;
      const again = (): unknown => browser.tabs.create({ url });
      return [
        h(
          "section",
          { class: "card" },
          h("h2", null, t.waiting),
          h("div", null, h("span", { class: "small mut" }, t.code), h("div", { class: "code" }, code)),
          h("p", { class: "mut" }, t.waitingText),
          new URL(url).searchParams.has("client") ? null : h("p", { class: "small mut" }, t.waitingCli),
          h("div", { class: "bar open" }, h("i", null)),
          h("div", { class: "actions" }, button(t.openAgain, again, { class: "btn line" }), button(t.cancel, () => (drop(), endLink("")), { class: "btn line" })),
        ),
      ];
    }
    const key = h("input", { type: "password", hint: t.keyHint, label: t.keyHint });
    key.autocomplete = "off";
    const paste = h("form", { on: { submit: (event) => (event.preventDefault(), void useKey(key.value.trim())) } }, h("div", { class: "field" }, key), h("div", { class: "row" }, h("span", { class: "small mut" }, t.keySafe), h("button", { class: "btn line", type: "submit" }, t.save)));
    return [
      noticeView(),
      h("section", { class: "card" }, h("h2", null, t.signInTitle), h("p", { class: "mut" }, t.signInText), button(t.signIn, startLink, { class: "btn wide" }), h("details", null, h("summary", null, t.haveKey), paste)),
      button(t.back, home, { class: "text plain" }),
    ];
  }
  async function startLink(): Promise<void> {
    notice = "";
    try {
      const started = await askLink(open);
      if (!started) return;
      // The page's Chinese address where the browser is Chinese; the link's ID, and who asked, is all it reads.
      const url = `${site(consoleUrl("link", lang))}&${new URL(started.verification_url).searchParams.toString()}`;
      link = { ...started, url };
      await browser.storage.session.set({ link });
      await browser.tabs.create({ url });
      draw();
      void waitForLink();
    } catch (error) {
      await endLink(say(error instanceof ApiError ? error.body : { code: "network" }));
    }
  }
  async function waitForLink(): Promise<void> {
    const mine = link!;
    const key = await approved(mine, open);
    // Cancelled, or signed in some other way.
    if (link !== mine) return;
    await endLink(key ? "" : t.linkOver);
    if (key) await useKey(key);
  }
  async function endLink(said: string): Promise<void> {
    link = undefined;
    notice = said;
    await browser.storage.session.remove("link");
    draw();
  }
  async function useKey(key: string): Promise<void> {
    if (!key) return;
    try {
      if (!(await signIn(key))) return;
    } catch (error) {
      notice = error instanceof ApiError && error.code !== "unauthorized" ? say(error.body) : t.keyWrong;
      return draw();
    }
    await readRecent(login()!);
    own.renewed?.();
    // Back to what was being asked for, as it was chosen.
    home();
  }
  // The key is taken off this computer: what runs with it stops, and nothing of it is shown any more.
  async function leaveKey(said = ""): Promise<void> {
    const out = signOut();
    job = undefined;
    recent = [];
    notice = said;
    view = said ? "signin" : "consent";
    own.renewed?.();
    draw();
    await out;
  }
  // The person's own signing out also takes back what they agreed to: the panel asks anew.
  const leaveAccount = async (): Promise<void> => void (await Promise.all([forgetAgreed(), leaveKey()]));
  async function readRecent(mine: Login): Promise<void> {
    const kept = await keptJobs<J>(mine.account!.keyId).catch(() => []);
    if (login() === mine) recent = kept;
  }
  // The balance and the jobs as they are now. Which jobs are this key's is known once the service has said whose key it is.
  async function look(mine: Login): Promise<void> {
    try {
      await refresh(mine);
    } catch {
      if (login() === mine) await leaveKey(t.errors.unauthorized!);
      return;
    }
    if (mine.account) await readRecent(mine);
  }
  function account(): Child[] {
    const to = (text: string, path: string): HTMLElement => h("a", { href: site(path) }, text);
    const { account: now } = login() ?? {};
    return [
      h(
        "section",
        { class: "card" },
        h("h2", null, t.account),
        h("div", { class: "facts" }, h("b", null, now ? cents(now.balance) : "…")),
        h("dl", null, h("dt", null, t.key), h("dd", null, now ? `${now.prefix}…` : "…")),
        h("div", { class: "links" }, to(t.topUp, consoleUrl("billing", lang)), to(t.usage, consoleUrl("calls", lang)), to(t.privacy, legalUrl("privacy", lang))),
        button(t.signOut, leaveAccount, { class: "btn line" }),
        h("p", { class: "small mut" }, `${t.signOutNote} v${browser.runtime.getManifest().version}`),
      ),
      button(t.back, () => ((view = job ? "job" : "home"), draw()), { class: "text plain" }),
    ];
  }

  // --- the start ---
  async function start(): Promise<void> {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    el("account").addEventListener("click", () => {
      view = login() ? "account" : "signin";
      notice = "";
      draw();
    });
    // Held until this panel is gone, and waited for while another window has it: that one signs in, fetches, clears and
    // reads what is kept, and this one does none of it.
    const said = setTimeout(draw, 200);
    await new Promise<void>((mine) => void navigator.locks.request("panel", () => (mine(), new Promise(() => undefined))));
    clearTimeout(said);

    windowId = (await browser.windows.getCurrent()).id ?? -1;
    browser.storage.onChanged.addListener((changes, area) => {
      if (area === "session" && view !== "consent") clicked(changes[clickKey(windowId)]?.newValue);
    });
    // Back from topping up, say: the balance shown is the one there is.
    window.addEventListener("focus", async () => {
      const mine = login();
      if (!mine || running) return;
      const was = mine.account?.balance;
      await look(mine);
      if (!mine.account || mine.account.balance === was) return;
      // Where a form is, only the balance is written anew: a press, or a word being typed, may be under way.
      if (view === "home") el("account").textContent = t.balance(cents(mine.account.balance));
      else draw();
    });
    view = "consent";
    if (await hasAgreed()) await enter();
    else draw();
  }
  async function enter(): Promise<void> {
    view = "home";
    const at = clickKey(windowId);
    const [key, session] = await Promise.all([keptKey(), browser.storage.session.get([at, "link"])]);
    if (key) resume(key);
    clicked(session[at]);
    draw();
    const mine = login();
    if (mine) {
      await look(mine);
      draw();
      return;
    }
    void keptJobs("").catch(() => undefined);
    if (session.link && session.link.until > Date.now()) {
      link = session.link;
      view = "signin";
      draw();
      void waitForLink();
    }
  }
  return {
    open,
    view: () => view,
    draw,
    home,
    say: (text) => void (notice = text),
    notice: noticeView,
    recent: recentView,
    running: () => running,
    stopping: () => stop.asked,
    stop: () => ((stop.asked = true), draw()),
    go,
    allowed,
    readPage,
    start,
  };
}
