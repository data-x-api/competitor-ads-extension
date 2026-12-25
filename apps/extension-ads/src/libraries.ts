// THE table of what the extension asks of each public ad library: which endpoint gives a brand's ads, how the brand is
// named to it, where it can look, and how many ads a page has. Nothing else in the extension names an endpoint of a
// library. test/libraries.test.ts holds it to the definitions (each is on sale and takes what is sent).
import type { Item } from "@dataxapi/extension/api";
import type { Text } from "@dataxapi/extension/platforms";
import { c, figure, idOf, line, words, type Cell, type Column, type Lang } from "@dataxapi/extension/sheet";

export type LibraryId = "meta" | "google" | "tiktok" | "linkedin";
const t = (zh: string, en: string): Text => ({ zh, en });

export interface Library {
  id: LibraryId;
  name: Text;
  // Where its ads are shown, in a line.
  about: Text;
  // The countries it can be asked about, where it has only some.
  regions?: readonly string[];
}
// TikTok shows its ads of the European Union, the EEA, the United Kingdom, Brazil and Turkey, and of nowhere else.
export const TIKTOK_REGIONS: readonly string[] = "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB BR TR".split(" ");
export const LIBRARIES: { readonly [id in LibraryId]: Library } = {
  meta: { id: "meta", name: t("Meta", "Meta"), about: t("Facebook、Instagram", "Facebook, Instagram") },
  google: { id: "google", name: t("Google", "Google"), about: t("搜索、YouTube、展示广告", "Search, YouTube, display") },
  tiktok: { id: "tiktok", name: t("TikTok", "TikTok"), about: t("欧洲、英国、巴西、土耳其", "Europe, UK, Brazil, Turkey"), regions: TIKTOK_REGIONS },
  linkedin: { id: "linkedin", name: t("LinkedIn", "LinkedIn"), about: t("动态、招聘、对话广告", "Feed, job and message ads") },
};
export const ALL = Object.keys(LIBRARIES) as LibraryId[];
export const serves = (id: LibraryId, region: string | undefined): boolean => !region || !LIBRARIES[id].regions || LIBRARIES[id].regions.includes(region);

// The endpoints, by what they are asked for.
export const ASKS = {
  // Who a brand is there: a Facebook page by its address, advertisers by name.
  page: "facebook.pages.get",
  metaNames: "meta.advertisers.search",
  googleNames: "google.advertisers.search",
  // Their ads.
  metaNow: "meta.advertisers.ads.list",
  metaPast: "meta.advertisers.ads.history.list",
  googleSite: "google.domains.ads.list",
  googleOne: "google.advertisers.ads.list",
  tiktok: "tiktok.ads.search",
  tiktokIn: "tiktok.ads.region.search",
  linkedin: "linkedin.ads.search",
} as const;
export const capabilitiesOf = (): string[] => Object.values(ASKS);

// The countries offered: where most advertising is bought. A library that has nothing there says so by having no ads.
export const COUNTRIES: readonly string[] = "US GB CA AU DE FR IT ES NL BE AT CH SE NO DK FI IE PL PT CZ RO GR HU TR BR MX AR CL CO JP KR SG MY TH VN ID PH IN AE SA IL ZA NZ HK TW".split(" ");
const OWN_NAMES: { [code: string]: Text } = { HK: t("中国香港", "Hong Kong"), TW: t("中国台湾", "Taiwan") };
export const countryName = (code: string, lang: Lang): string => OWN_NAMES[code]?.[lang] ?? new Intl.DisplayNames([lang === "zh" ? "zh-CN" : "en"], { type: "region" }).of(code) ?? code;

// --- an ad as columns -----------------------------------------------------------------------------------------------------
const ext = (row: Item): Item => row.ext ?? {};
export const day = (value: unknown): string | null => (typeof value === "string" && /^\d{4}-\d\d-\d\d/.test(value) ? value.slice(0, 10) : null);
// From its first day to the last it was seen, both counted.
export function daysOf(row: Item): number | null {
  const [from, to] = [day(row.first_shown_at), day(row.last_shown_at)];
  return from && to && to >= from ? Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1 : null;
}
const FORMATS: { readonly [format: string]: Text } = { image: t("图片", "Image"), video: t("视频", "Video"), carousel: t("轮播", "Carousel"), text: t("文字", "Text") };
// The library's own word for one that is none of these ("Job Ad").
export const formatOf = (row: Item, lang: Lang): string | null => FORMATS[row.format]?.[lang] ?? words(ext(row).format_label) ?? (row.format === "other" ? (lang === "zh" ? "其他" : "Other") : null);
const PLACES: readonly (readonly [string, string])[] = [["facebook", "Facebook"], ["instagram", "Instagram"], ["messenger", "Messenger"], ["audience_network", "Audience Network"], ["threads", "Threads"], ["whatsapp", "WhatsApp"]];
export const placesOf = (row: Item): string[] => PLACES.filter(([id]) => ext(row).platforms?.[id] === true).map(([, name]) => name);
const between = (row: Item): string => (row.lang === "en" ? ", " : "、");
// A library's own sentence about who it is aimed at, its lines as one and without the words it always begins with.
const aim = (value: unknown): string | null => words(line(typeof value === "string" ? value.replace(/^\s*Targeting includes\s*/i, "") : ""));
const links = (value: unknown): string | null => (Array.isArray(value) && value.length > 0 ? value.filter((each) => typeof each === "string").join("\n") : null);
// The cards of a carousel, where they say different things.
function cardsOf(row: Item): Cell {
  const said = [...new Set(((ext(row).cards ?? []) as Item[]).map((card) => line(card.title)).filter(Boolean))];
  return said.length > 1 ? said.map((title, at) => `${at + 1}. ${title}`).join("\n") : null;
}

export const COLUMNS: readonly Column[] = [
  c("广告库", "Ad library", (row) => LIBRARIES[row.library as LibraryId].name[row.lang as Lang], 11),
  c("广告主", "Advertiser", (row) => words(row.advertiser?.name), 24),
  c("形式", "Format", (row) => formatOf(row, row.lang), 9),
  c("标题", "Headline", (row) => words(row.title), 34),
  c("正文", "Text", (row) => words(row.text), 60),
  c("按钮", "Button", (row) => words(ext(row).cta), 14),
  c("落地页", "Landing page", (row) => words(row.landing_url), 44),
  c("开始投放", "First shown", (row) => day(row.first_shown_at), 12),
  c("最后投放", "Last shown", (row) => day(row.last_shown_at), 12),
  c("投放天数", "Days shown", daysOf, 10),
  c("同文案广告数", "Ads with this copy", (row) => figure(row.same), 13),
  c("还在投", "Still running", (row) => (typeof ext(row).active === "boolean" ? (row.lang === "en" ? (ext(row).active ? "Yes" : "No") : ext(row).active ? "是" : "否") : null), 9),
  c("投放位置", "Shown on", (row) => words(placesOf(row).join(between(row))), 24),
  c("展示次数", "Impressions", (row) => words(ext(row).impressions_range), 13),
  c("触达人数", "People reached", (row) => words(ext(row).audience_range), 13),
  c("定向地区", "Locations targeted", (row) => aim(ext(row).targeting_location), 32),
  c("定向语言", "Languages targeted", (row) => aim(ext(row).targeting_language), 18),
  c("轮播各卡片标题", "Headlines of the cards", cardsOf, 32),
  c("原广告", "Ad", (row) => words(row.url), 44),
  c("图片链接", "Images", (row) => links(row.images), 30),
  c("视频链接", "Videos", (row) => links(row.videos), 30),
  idOf("广告编号", "Ad ID", (row) => words(row.id), 24),
];
