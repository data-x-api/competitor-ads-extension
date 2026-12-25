// The ads of a job as a table: one an ad, of every library alike.
import type { Item } from "@dataxapi/extension/api";
import { htmlOf, line, sheetFrom, tableOf, when, type Lang, type Sheet } from "@dataxapi/extension/sheet";
import { sayBill } from "@dataxapi/extension/words";
import { COLUMNS, countryName, LIBRARIES } from "./libraries.js";
import { shortOf, usable, type Job } from "./run.js";
import { sayShort, TEXT } from "./text.js";

export const sheetOf = (rows: readonly Item[], lang: Lang): Sheet => sheetFrom(COLUMNS, rows.map((row) => ({ ...row, lang })), lang);
// For a spreadsheet to paste. A link to a picture is some hundred characters long: a cell that wrapped it would make every
// row fill the screen.
export const pasteOf = (sheet: Sheet, lang: Lang): string => htmlOf(sheet, lang === "zh" ? "续" : "part").replaceAll("<td", '<td nowrap').replaceAll('nowrap style="', 'nowrap style="white-space:nowrap;');
// Whose ads they are: the name, or what stands for it until it is known.
export const brandOf = ({ ask: { brand } }: Job): string => line(brand.name || brand.domain || String(brand.page?.url ?? brand.page?.id ?? brand.meta ?? "").replace(/^https:\/\/www\./, ""));
const askedOf = (job: Job, lang: Lang): string => [usable(job.ask).map((id) => LIBRARIES[id].name[lang]).join(lang === "zh" ? "、" : ", "), job.ask.region ? countryName(job.ask.region, lang) : "", job.ask.past && job.ask.libraries.includes("meta") ? TEXT[lang].pastToo : ""].filter(Boolean).join(" · ");
export const headingOf = (job: Job, lang: Lang): string => [brandOf(job), askedOf(job, lang)].filter(Boolean).join(" · ");
const fetchedAt = (job: Job): string => when(new Date(job.finishedAt ?? Date.now()).toISOString()) ?? "";

export function aboutOf(job: Job, count: number, lang: Lang): [string, string][] {
  const zh = lang === "zh";
  const short = shortOf(job);
  return [
    [zh ? "品牌" : "Brand", brandOf(job)],
    ...(job.ask.brand.domain ? [[zh ? "官网" : "Site", job.ask.brand.domain] as [string, string]] : []),
    [zh ? "查了哪些" : "Looked in", askedOf(job, lang)],
    [zh ? "广告数" : "Ads", String(count)],
    [zh ? "取数时间" : "Fetched at", fetchedAt(job)],
    [zh ? "数据从哪来" : "Where they are from", TEXT[lang].figures],
    [zh ? "图片和视频链接" : "Image and video links", TEXT[lang].linksNote],
    ...(short ? [[zh ? "没有的部分" : "Not here", sayShort(lang, short).join(" ")] as [string, string]] : []),
    [zh ? "扣费" : "Charged", sayBill(TEXT[lang], job)],
    [zh ? "取数工具" : "Fetched with", "DataXAPI · https://dataxapi.com"],
  ];
}
// For an AI to read: what an ad says and how long it has run, without the long links. `most`: as many characters as one
// message takes.
const UNREAD = ["图片链接", "视频链接", "Images", "Videos"];
export function markdownOf(job: Job, rows: readonly Item[], lang: Lang, most = Infinity): { text: string; count: number } {
  const all = sheetOf(rows, lang);
  const kept = all.columns.flatMap(({ name, id }, at) => (id || UNREAD.includes(name) ? [] : [at]));
  const sheet: Sheet = { columns: kept.map((at) => all.columns[at]!), rows: all.rows.map((row) => kept.map((at) => row[at]!)) };
  const whole = tableOf(sheet);
  const count = whole.length > most ? Math.max(1, Math.floor((rows.length * most) / whole.length)) : rows.length;
  const table = count < rows.length ? tableOf({ ...sheet, rows: sheet.rows.slice(0, count) }) : whole;
  const short = shortOf(job);
  return { count, text: [`# ${headingOf(job, lang)}`, "", table, "", ...(short ? [sayShort(lang, short).join(" "), ""] : []), `${TEXT[lang].figures}${lang === "zh" ? "取数时间" : " Fetched at"} ${fetchedAt(job)}`, ""].join("\n") };
}
