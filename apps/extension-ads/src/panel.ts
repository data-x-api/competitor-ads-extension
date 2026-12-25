// This extension's two screens: whose ads are wanted and from which libraries, and the ads found, of which those of the
// advertisers ticked are downloaded. What stands around them is the shared shell's.
import type { Item } from "@dataxapi/extension/api";
import { money } from "@dataxapi/extension/catalog";
import { login } from "@dataxapi/extension/login";
import { spentOf, type Paid } from "@dataxapi/extension/pay";
import { csvOf, fileName, forPaste, line, tsvOf, xlsxOf } from "@dataxapi/extension/sheet";
import { button, cents, click, download, flash, h, lang, shell, site, type Child } from "@dataxapi/extension/shell";
import { n, sayBill, sayError, sayPending } from "@dataxapi/extension/words";
import { consoleUrl } from "@dataxapi/definitions/urls";
import { brandIn, type Brand } from "./brand.js";
import { aboutOf, brandOf, headingOf, markdownOf, pasteOf, sheetOf } from "./files.js";
import { ALL, capabilitiesOf, COUNTRIES, countryName, day, daysOf, formatOf, LIBRARIES, placesOf, serves, type LibraryId } from "./libraries.js";
import { adsIn, alsoCost, askAlso, askMore, canGoOn, costOf, endpointsFor, groupOf, groupsOf, lookupsLeft, moreCost, nameless, oneOfEach, others, pagesLeft, run, shortOf, starting, TRIAL, usable, type Ask, type Group, type Job } from "./run.js";
import { sayShort, TEXT } from "./text.js";

const zh = lang === "zh";
const EACH = [40, 100, 200, 500];
const inAll = (brand: Brand): Ask => ({ brand, libraries: [...ALL], each: 40, past: false });
const words = { ...TEXT[lang], signInText: `${TEXT[lang].signInText}${zh ? "" : " "}${TEXT[lang].trial(n(Math.floor(TRIAL / costOf({}, inAll({ name: "a", domain: "a.com" })))))}` };
const t = words;
const listed = (all: readonly string[]): string => all.join(zh ? "、" : ", ");

// --- the state ---------------------------------------------------------------------------------------------------------
let target = "";
// The brand's name as the person wrote it; until then it is the one the address says.
let named: string | undefined;
let libraries = new Set<LibraryId>(ALL);
let region = "";
let each = EACH[0]!;
let past = false;
let hint = "";
// The prices as the service gives them now. Nothing can be started before they are read (or could not be: then the ones
// packed with the extension stand), so what is shown is what a job is held to.
let prices: Paid["prices"] = {};
let priced = false;
// Between the press and the run: no second press counts.
let busy = false;
// Of the job that shows: which advertisers are ticked, how the ads are ordered, what else is to be searched, and how
// many are drawn.
let shown: string | undefined;
let ticked = new Set<string>();
let known = new Set<string>();
let order: keyof typeof t.orders = "found";
let also = new Set<string>();
let drawn = 20;

const ui = shell<Job>({ words, home, job: jobView, heading: (job) => headingOf(job, lang), handed });
const say = (error: { code: string }): string => sayError(t, lang, error);

// The page the icon was clicked on: a brand's site, or its page.
function handed(address: string): void {
  hint = "";
  if (!address) return;
  const brand = brandIn(address);
  if (!brand) return void (hint = t.notABrand);
  target = brand.domain ?? (brand.page ? String(brand.page.url ?? `https://www.facebook.com/profile.php?id=${brand.page.id}`) : brand.meta ? `https://www.facebook.com/ads/library/?view_all_page_id=${brand.meta}` : brand.name);
  named = undefined;
}
async function usePage(): Promise<void> {
  if (!(await ui.readPage())) {
    hint = t.noPage;
    ui.draw();
  }
}

// --- what is wanted ------------------------------------------------------------------------------------------------------
// As it stands in the form, and what is wrong with it if anything is.
function asked(): { ask?: Ask; wrong?: string; empty?: true } {
  if (!target.trim()) return { wrong: t.needTarget, empty: true };
  const read = brandIn(target);
  if (!read) return { wrong: t.unread };
  const ask: Ask = { brand: { ...read, name: line(named ?? read.name) }, libraries: ALL.filter((id) => libraries.has(id)), each, past, ...(region ? { region } : {}) };
  if (usable(ask).length === 0) return { wrong: t.needLibrary };
  return nameless(ask) ? { ask, wrong: t.needBrand } : { ask };
}

// The boxes, made once: typing is not interrupted by a drawing.
const typed = (does: () => void) => ({ input: () => (does(), (hint = ""), weigh()), keydown: (event: Event) => void ((event as KeyboardEvent).key === "Enter" && !(event as KeyboardEvent).isComposing && !begin.disabled && start()) });
const targetBox = h("input", { type: "text", hint: t.targetHint, label: t.target, on: typed(() => ((target = targetBox.value), (named = undefined))) });
const brandBox = h("input", { type: "text", hint: t.brandHint, label: t.brand, on: typed(() => (named = brandBox.value)) });
for (const box of [targetBox, brandBox]) Object.assign(box, { autocomplete: "off", spellcheck: false });
const brandLine = h("label", { class: "box" }, t.brand, brandBox);
const price = h("span", { class: "cost" });
const begin = button(t.find, start);
const aside = h("p", { class: "small bad" });
// The line of what it costs and the button, written anew in place as the form is filled in.
function weigh(): void {
  const { ask, wrong, empty } = asked();
  const read = brandIn(target);
  // A name typed in the first box is the name.
  brandLine.hidden = !read || !(read.domain || read.page || read.meta);
  if (named === undefined && document.activeElement !== brandBox) brandBox.value = read?.name ?? "";
  brandBox.placeholder = read?.page ? t.brandFromPage : t.brandHint;
  const paused = ask !== undefined && endpointsFor(ask).some((id) => prices[id]?.paused);
  price.className = `cost${wrong && !empty ? " bad" : ""}`;
  price.textContent = wrong ?? (paused ? t.paused : !priced ? t.checking : t.cost(usable(ask!).length, money(costOf(prices, ask!))));
  begin.disabled = busy || !priced || paused || wrong !== undefined;
  const away = ALL.filter((id) => libraries.has(id) && !serves(id, region || undefined));
  aside.textContent = away.length > 0 ? t.notThere(listed(away.map((id) => LIBRARIES[id].name[lang])), countryName(region, lang)) : "";
  aside.hidden = away.length === 0;
}

function home(): Child[] {
  readPrices();
  if (targetBox.value !== target) targetBox.value = target;
  if (named !== undefined) brandBox.value = named;
  weigh();
  const choice = (label: string, options: HTMLOptionElement[], does: (value: string) => void): HTMLElement => h("label", { class: "box" }, label, h("select", { on: { change: (event) => (does((event.target as HTMLSelectElement).value), weigh()) } }, ...options));
  const tick = (checked: boolean, does: () => void): HTMLInputElement => h("input", { type: "checkbox", checked, on: { change: () => (does(), weigh()) } });
  const names = COUNTRIES.map((code) => h("option", { value: code, selected: region === code }, countryName(code, lang)));
  return [
    ui.notice(),
    hint ? h("div", { class: "note" }, hint) : null,
    h(
      "section",
      { class: "card ask" },
      h("div", { class: "row" }, h("h3", null, t.title), button(t.usePage, usePage, { class: "text" })),
      h("label", { class: "box" }, t.target, targetBox),
      brandLine,
      h("div", { class: "box" }, h("span", null, t.libraries), h("div", { class: "libs" }, ...ALL.map((id) => h("label", null, tick(libraries.has(id), () => (libraries.has(id) ? libraries.delete(id) : libraries.add(id))), h("span", null, LIBRARIES[id].name[lang], h("small", null, LIBRARIES[id].about[lang])))))),
      h("div", { class: "form" }, choice(t.region, [h("option", { value: "" }, t.anywhere), ...names], (value) => (region = value)), choice(t.each, EACH.map((size) => h("option", { value: String(size), selected: each === size }, t.ads(size))), (value) => (each = Number(value)))),
      h("div", { class: "opts" }, h("label", null, tick(past, () => (past = !past)), t.past)),
      aside,
      h("div", { class: "go" }, price, begin),
    ),
    ui.recent(),
  ];
}
// Read once for each job begun from here, and written into the screen that shows when they come.
let asking = false;
function readPrices(): void {
  if (priced || asking) return;
  asking = true;
  void ui.open.prices(capabilitiesOf()).then((read) => {
    [prices, priced, asking] = [read, true, false];
    if (ui.view() === "home") weigh();
    else if (ui.view() === "job" && !ui.running()) ui.draw();
  });
}

async function start(): Promise<void> {
  const { ask } = asked();
  if (busy || ui.running() || begin.disabled || !ask) return;
  // What the person sees is taken down before anything is waited for.
  const at = prices;
  const seen = JSON.stringify(ask);
  busy = true;
  weigh();
  // The least it can do something with: one request of each kind it begins with.
  const mine = await ui.allowed(Math.min(costOf(at, ask), costOf(at, { ...ask, each: 1 })), endpointsFor(ask));
  busy = false;
  if (!mine) return void (ui.view() === "home" && ui.draw());
  // Something else was filled in meanwhile: that is another job.
  if (ui.view() !== "home" || JSON.stringify(asked().ask) !== seen) return ui.draw();
  await go(starting(mine, ask, at));
}
const go = (job: Job): Promise<void> => ui.go(job, run);

// --- the ads found ----------------------------------------------------------------------------------------------------------
// Advertisers taken for the brand are ticked as they come, until the person says otherwise.
function groups(job: Job): Group[] {
  if (shown !== job.id) {
    shown = job.id;
    [ticked, known, order, also, drawn] = [new Set(), new Set(), "found", new Set(), 20];
  }
  const all = groupsOf(job);
  for (const { key, own } of all) {
    if (own && !known.has(key)) ticked.add(key);
    known.add(key);
  }
  return all;
}
const figureOf = { found: null, longest: daysOf, newest: (row: Item) => Date.parse(day(row.first_shown_at) ?? "") || null, copies: (row: Item) => row.same as number | null };
// Those of the ticked, in the order asked for: what the files have.
function picked(job: Job): Item[] {
  groups(job);
  const rows = adsIn(job).filter((row) => ticked.has(groupOf(row)));
  const by = figureOf[order];
  return by ? rows.sort((a, b) => (by(b) ?? -1) - (by(a) ?? -1)) : rows;
}
const short = (value: number): string => (value >= 10_000 ? (zh ? `${Math.round(value / 1_000) / 10} 万` : value >= 1e6 ? `${Math.round(value / 1e5) / 10}M` : `${Math.round(value / 1_000)}K`) : n(value));

function jobView(now: Job): Child[] {
  const head = h("div", { class: "what" }, h("h2", null, brandOf(now)), h("span", { class: "link" }, headingOf(now, lang).slice(brandOf(now).length).replace(/^ · /, "")));
  if (now.state === "running") {
    const all = now.sources.reduce((sum, { pages }) => sum + pages, 0);
    const left = now.sources.reduce((sum, source) => sum + pagesLeft(source), 0);
    const bar = h("div", { class: "bar" }, h("i", null));
    (bar.firstElementChild as HTMLElement).style.width = `${all === 0 ? 4 : Math.max(4, Math.round(((all - left) / all) * 100))}%`;
    return [
      head,
      h(
        "section",
        { class: "card", id: "running" },
        h("h3", null, ui.stopping() ? t.stopping : lookupsLeft(now).length > 0 ? t.running.who : t.running.ads),
        bar,
        h("div", { class: "pair" }, h("span", null, t.got(now.rows.length)), h("span", null, t.spentNow(money(spentOf(now))))),
        h("p", { class: "small mut" }, t.keepOpen),
        button(t.stop, ui.stop, { class: "btn line wide", disabled: ui.stopping() }),
      ),
    ];
  }
  readPrices();
  const { failure } = now;
  const found = groups(now);
  const some = picked(now);
  const got = now.rows.length;
  const missing = shortOf(now);
  const pending = sayPending(t, now);
  const empty = got === 0 && now.state === "done" && !failure;
  const title = empty ? t.none : now.stopped ? t.halted : got === 0 ? t.missed : now.state !== "done" || missing?.cut.length ? t.half : t.done;
  const trouble = failure ? h("div", { class: "note" }, say(failure), failure.request_id && !failure.why && !["network", "insufficient_balance", "unauthorized"].includes(failure.code) ? h("small", null, t.errorId(failure.request_id)) : null) : null;
  const wallet = ["insufficient_balance", "key_budget_exceeded"].includes(failure?.code ?? "") ? h("div", { class: "links" }, h("a", { href: site(consoleUrl("billing", lang)) }, t.topUp), h("a", { href: site(consoleUrl("keys", lang)) }, t.keyLimit)) : null;
  const { account } = login() ?? {};
  const facts = h("div", { class: "facts" }, h("span", null, title), got > 0 ? h("b", null, t.total(got)) : null, h("span", null, [got > 0 ? t.from(new Set(now.rows.map(({ library }) => library)).size) : "", sayBill(t, now), account ? t.balance(cents(account.balance)) : ""].filter(Boolean).join(zh ? "，" : ". ")));
  const none = some.length === 0;
  return [
    head,
    ui.notice(),
    h(
      "section",
      { class: "card" },
      facts,
      empty && !missing?.unsure.length ? h("p", { class: "mut" }, t.noneText) : null,
      trouble,
      pending ? h("div", { class: "note" }, pending, now.state === "done" ? h("a", { href: site(consoleUrl("calls", lang)) }, t.usage) : null) : null,
      missing && !(failure && got === 0) ? h("div", { class: "note plain" }, ...sayShort(lang, missing).map((each) => h("div", null, each))) : null,
      wallet,
      now.state === "paused" ? button(failure && got === 0 ? t.again : t.goOn, () => go(now), { class: `btn wide${got > 0 ? " line" : ""}` }) : null,
      got > 0 ? h("div", { class: "actions" }, button(`${t.excel}${some.length < got ? ` (${n(some.length)})` : ""}`, () => save(now, "xlsx"), { class: "btn first", disabled: none }), button(t.csv, () => save(now, "csv"), { class: "btn line", disabled: none }), tableButton(now, none), copyButton(now, none)) : null,
      got > 0 ? h("p", { class: "small mut" }, t.tableNote) : null,
    ),
    got > 0 ? whoView(now, found, some.length) : null,
    // First where a library has nobody of just that name: one of these is what is wanted.
    missing?.unsure.length ? alsoView(now) : null,
    got > 0 ? listView(some) : null,
    missing?.unsure.length ? null : alsoView(now),
    button(t.another, () => ((priced = false), ui.home()), { class: "text plain" }),
  ];
}

const badge = (id: LibraryId): HTMLElement => h("i", { class: "lib" }, LIBRARIES[id].name[lang]);
function whoView(now: Job, found: readonly Group[], some: number): HTMLElement {
  const { domain } = now.ask.brand;
  const more = 40;
  const row = ({ key, library, name, count }: Group): HTMLElement =>
    h("li", null, h("label", null, h("input", { type: "checkbox", checked: ticked.has(key), on: { change: () => (ticked.has(key) ? ticked.delete(key) : ticked.add(key), ui.draw()) } }), h("span", { class: "of" }, badge(library), h("span", { class: "name" }, name || "—"), h("span", { class: "mut" }, t.ads(count)))));
  return h(
    "section",
    { class: "card" },
    h("div", { class: "row" }, h("h3", null, t.who), h("span", { class: "small mut" }, t.picked(some))),
    h("ul", { class: "list pick who" }, ...found.map(row)),
    h("p", { class: "small mut" }, t.whoNote),
    domain && found.filter(({ library }) => library === "google").length > 1 ? h("p", { class: "small mut" }, t.siteNote(domain)) : null,
    now.state === "done" && canGoOn(now).length > 0 ? button(t.moreEach(more, money(moreCost(now, prices, more))), () => goOn(now, moreCost(now, prices, more), canGoOn(now).map(({ capability }) => capability), (at) => askMore(now, at, more)), { class: "btn line wide", disabled: !priced || busy }) : null,
  );
}
// Advertisers of the same name that were not asked for: a brand's accounts for other countries are among them.
function alsoView(now: Job): HTMLElement | null {
  const offered = others(now).slice(0, 8);
  if (now.state !== "done" || offered.length === 0) return null;
  const some = offered.filter(({ id }) => also.has(id));
  const cost = alsoCost(now, prices, some);
  return h(
    "section",
    { class: "card" },
    h("h3", null, t.also),
    h("ul", { class: "list pick who" }, ...offered.map(({ id, library, name, size, handle, region: at }) => h("li", null, h("label", null, h("input", { type: "checkbox", checked: also.has(id), on: { change: () => (also.has(id) ? also.delete(id) : also.add(id), ui.draw()) } }), h("span", { class: "of" }, badge(library), h("span", { class: "name" }, `${name}${handle ? ` @${handle}` : at ? ` (${at})` : ""}`), h("span", { class: "mut" }, library === "meta" ? t.likes(short(size)) : t.estimate(short(size)))))))),
    h("p", { class: "small mut" }, t.alsoNote),
    h("div", { class: "go" }, h("span", { class: "cost" }, !priced ? t.checking : some.length === 0 ? t.alsoPick : t.alsoCost(some.length, money(cost))), button(t.addAlso, () => goOn(now, cost, endpointsFor({ ...now.ask, brand: { name: "", meta: "1" }, libraries: [...new Set(some.map(({ library }) => library))] }), (at) => (askAlso(now, at, some), (also = new Set()))), { disabled: !priced || busy || some.length === 0 })),
  );
}
// More of the same job: at the prices shown, once it can be paid for.
async function goOn(now: Job, least: number, needs: string[], asks: (at: Paid["prices"]) => void): Promise<void> {
  if (busy || ui.running()) return;
  const at = prices;
  busy = true;
  const mine = await ui.allowed(least, needs);
  busy = false;
  // Another account came, or another job was opened, meanwhile.
  if (!mine || mine.account?.keyId !== now.owner || ui.view() !== "job" || shown !== now.id) return ui.draw();
  asks(at);
  await go(now);
}

function listView(some: readonly Item[]): HTMLElement {
  const all = oneOfEach(some);
  const row = (ad: Item): HTMLElement => {
    const form = formatOf(ad, lang) ?? "";
    const title = line(ad.title);
    const said = line(ad.text);
    const days = daysOf(ad);
    const { impressions_range: seen, audience_range: reached } = ad.ext ?? {};
    const span = [day(ad.first_shown_at), day(ad.last_shown_at)].filter(Boolean).join(" – ");
    const facts = [form, days === null ? "" : t.days(days), (ad.same ?? 0) > 1 ? t.copies(ad.same) : "", seen ? t.impressions(line(seen)) : "", reached ? t.reached(line(reached)) : "", listed(placesOf(ad).slice(0, 2))];
    let where = "";
    try {
      where = new URL(ad.landing_url).hostname.replace(/^www\./, "");
    } catch {}
    return h(
      "li",
      null,
      h("span", { class: "of" }, badge(ad.library), h("b", { class: "name" }, title || said.slice(0, 80) || t.untitled(form))),
      title && said && said !== title ? h("span", { class: "clip" }, said) : null,
      h("span", { class: "fig" }, ...facts.filter(Boolean).map((each) => h("span", null, each))),
      h("small", { class: "fig" }, h("span", null, span), ad.url ? h("a", { href: ad.url }, t.original) : null, where ? h("a", { href: ad.landing_url }, `${t.landing} ${where}`) : null),
    );
  };
  return h(
    "section",
    { class: "card" },
    h("div", { class: "row" }, h("h3", null, t.list), h("label", { class: "opts" }, t.order, h("select", { on: { change: (event) => ((order = (event.target as HTMLSelectElement).value as typeof order), ui.draw()) } }, ...(Object.keys(t.orders) as (typeof order)[]).map((one) => h("option", { value: one, selected: order === one }, t.orders[one]))))),
    h("ul", { class: "list ads" }, ...all.slice(0, drawn).map(row)),
    all.length > drawn ? button(t.showMore(Math.min(60, all.length - drawn)), () => ((drawn += 60), ui.draw()), { class: "text" }) : null,
  );
}

// --- the files -------------------------------------------------------------------------------------------------------------------
async function save(now: Job, form: "xlsx" | "csv"): Promise<void> {
  const rows = picked(now);
  const sheet = sheetOf(rows, lang);
  const name = `${fileName([brandOf(now), t.file])}.${form}`;
  if (form === "csv") download(csvOf(sheet), "text/csv;charset=utf-8", name);
  else download(await xlsxOf(sheet, aboutOf(now, rows.length, lang), t.sheets, zh ? "续" : "part"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", name);
}
// The whole table, for a spreadsheet to paste: only onto the clipboard, no other service is spoken to.
function tableButton(now: Job, disabled: boolean): HTMLButtonElement {
  const made: HTMLButtonElement = button(t.copyTable, async () => {
    const sheet = forPaste(sheetOf(picked(now), lang));
    const forms = { "text/plain": tsvOf(sheet), "text/html": pasteOf(sheet, lang) };
    try {
      await navigator.clipboard.write([new ClipboardItem(Object.fromEntries(Object.entries(forms).map(([type, text]) => [type, new Blob([text], { type })])))]);
      flash(made, t.tableCopied(sheet.rows.length), t.copyTable);
    } catch {
      flash(made, t.copyFailed, t.copyTable);
    }
  }, { class: "btn line", disabled });
  return made;
}
// As much of it as an AI takes in one message, then what to ask of it.
function copyButton(now: Job, disabled: boolean): HTMLButtonElement {
  const made: HTMLButtonElement = button(t.copy, async () => {
    const rows = picked(now);
    const { text, count } = markdownOf(now, rows, lang, 100_000);
    try {
      await navigator.clipboard.writeText(`${text}\n${t.prompt}\n`);
      flash(made, count < rows.length ? t.copiedPart(count) : t.copied, t.copy);
    } catch {
      flash(made, t.copyFailed, t.copy);
    }
  }, { class: "btn line first", disabled });
  return made;
}

void ui.start();
