// Whose ads are wanted, by what a person types or by the page now open: a site's address, a Facebook page's, an
// advertiser's page in Meta's ad library, or a name. An address is taken apart here and only the part that says who it
// is goes out: the domain, the page's own address, the number. And whether an advertiser that a library gives for a
// name is that brand.
import type { Params } from "@dataxapi/extension/platforms";

export interface Brand {
  // What it goes by: libraries are asked by it. Empty where only a Facebook page or a number is given.
  name: string;
  // Its site, whose ads Google's library finds by the address they lead to.
  domain?: string;
  // Its Facebook page, as the service takes one.
  page?: Params;
  // Its number in Meta's ad library.
  meta?: string;
}

const pageAt = (text: string): URL | null => {
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`);
    return /^https?:$/.test(url.protocol) && /^(?:[\p{L}\d](?:[\p{L}\d-]*[\p{L}\d])?\.)+[\p{L}][\p{L}\d-]+$/u.test(url.hostname) ? url : null;
  } catch {
    return null;
  }
};
// "shop.brand.co.uk" is of "brand.co.uk". Where shops stand under the host's own name, the whole of it is theirs.
const SECOND = /^(?:com?|net|org|gov|edu|ac|or|ne)$/;
const HOSTS = /(?:^|\.)(?:myshopify\.com|wixsite\.com|webflow\.io|github\.io|vercel\.app|netlify\.app|pages\.dev|carrd\.co|blogspot\.com|wordpress\.com|squarespace\.com)$/;
export function domainOf(host: string): string {
  const parts = host.toLowerCase().split(".");
  const kept = parts.length > 2 && ((parts.at(-1)!.length === 2 && SECOND.test(parts.at(-2)!)) || HOSTS.test(host.toLowerCase())) ? 3 : 2;
  return parts.slice(-kept).join(".");
}
const titled = (text: string): string => text.replace(/[-_.]+/g, " ").trim();

// Facebook's own pages, which are nobody's.
const OWN = /^(?:ads|business|groups|watch|marketplace|gaming|events|login|help|policies|privacy|share|reel|reels|photo|photos|video|videos|stories|hashtag|search|home|sharer|plugins|dialog|tr|people|pages|profile\.php|permalink\.php|story\.php|photo\.php)$/i;
const HANDLE = /^[\w.-]{3,}$/;
// A brand's own page elsewhere says its name at least.
const PROFILES: readonly (readonly [RegExp, RegExp])[] = [
  [/(^|\.)linkedin\.com$/, /^\/(?:company|showcase|school)\/([^/]+)/],
  [/(^|\.)instagram\.com$/, /^\/(?!p\/|reel|explore|stories|accounts)([\w.]+)\/?$/],
  [/(^|\.)tiktok\.com$/, /^\/@([\w.]+)/],
];
const SOCIAL = /(^|\.)(facebook|fb|linkedin|instagram|tiktok|google|youtube|x|twitter)\.com$/;

export function brandAt(address: string): Brand | null {
  const url = pageAt(address.trim());
  if (!url) return null;
  const host = url.hostname.toLowerCase();
  if (/(^|\.)(facebook|fb)\.com$/.test(host)) {
    const parts = url.pathname.split("/").filter(Boolean);
    const [first = ""] = parts;
    const meta = /^\/ads\/library/.test(url.pathname) ? (url.searchParams.get("view_all_page_id") ?? "") : "";
    if (/^\d{5,}$/.test(meta)) return { name: "", meta };
    if (/^profile\.php$/i.test(first)) return /^\d{5,}$/.test(url.searchParams.get("id") ?? "") ? { name: "", page: { id: url.searchParams.get("id")! } } : null;
    // An older address: /pages/Name/number, /people/Name/number, /Name-number.
    const number = /^(?:pages|people)$/i.test(first) ? parts.find((part) => /^\d{5,}$/.test(part)) : /-(\d{9,})$/.exec(first)?.[1];
    if (number) return { name: "", page: { id: number } };
    return HANDLE.test(first) && !OWN.test(first) ? { name: "", page: { url: `https://www.facebook.com/${first}` } } : null;
  }
  // Google's own library, open on a site's ads.
  if (host === "adstransparency.google.com") {
    const domain = url.searchParams.get("domain") ?? "";
    return domain && pageAt(domain) ? brandAt(domain) : null;
  }
  for (const [of, path] of PROFILES)
    if (of.test(host)) {
      const name = path.exec(decodeURI(url.pathname))?.[1];
      return name ? { name: titled(name) } : null;
    }
  if (SOCIAL.test(host) && url.pathname !== "/") return null;
  const domain = domainOf(host);
  return { name: titled(domain.split(".")[0]!), domain };
}
// What was typed: an address, or else a name.
export function brandIn(text: string): Brand | null {
  const said = text.trim();
  if (!said) return null;
  if (!/\s/.test(said) && /[./]/.test(said)) return brandAt(said) ?? (said.includes("/") ? null : { name: said.slice(0, 80) });
  return /[\p{L}\d]/u.test(said) ? { name: said.slice(0, 80) } : null;
}

// --- is it them ---------------------------------------------------------------------------------------------------------------
const wordsOf = (text: string): string[] => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().split(/[^\p{L}\d]+/u).filter(Boolean);
const joined = (text: string): string => wordsOf(text).join("");
export const same = (one: string, other: string): boolean => joined(one) !== "" && joined(one) === joined(other);
// An advertiser's name begins with the brand's, whole words of it: "Anker Innovations" is of Anker, "Ankeri" is not.
// An article before either counts for nothing.
export function belongs(brand: string, advertiser: string): boolean {
  const wanted = joined(brand);
  const name = wordsOf(advertiser);
  return wanted !== "" && (begins(wanted, name) || begins(wanted.replace(/^the(?=.{3})/, ""), name[0] === "the" ? name.slice(1) : name));
}
// What a registered name has after the brand's own: "Gymshark USA Inc" is Gymshark; "Anker Custom Homes, LLC" may be
// anybody.
const REGISTERED = new Set("inc incorporated llc ltd limited co company corp corporation plc pty lp llp gmbh ag kg bv nv sa sas sarl srl spa sl ab as aps oy pte pvt kk group holding holdings international global the usa us uk eu europe america americas canada australia ireland".split(" "));
export const registered = (brand: string, advertiser: string): boolean => {
  // "S.A." and "B.V." are a word each.
  const name = wordsOf(advertiser.replace(/\b(\p{L})\.(?=\p{L}\b)/gu, "$1"));
  const upTo = name.findIndex((_, at) => begins(joined(brand), name.slice(0, at + 1)));
  return joined(brand) !== "" && upTo >= 0 && name.slice(upTo + 1).every((word) => REGISTERED.has(word));
};
function begins(wanted: string, name: readonly string[]): boolean {
  let begun = "";
  for (const word of name) {
    begun += word;
    if (begun === wanted) return true;
    // Chinese and Japanese names are not set apart by spaces.
    if (/[\u3040-\u30ff\u3400-\u9fff]/.test(wanted) && begun.startsWith(wanted)) return true;
    if (!wanted.startsWith(begun)) return false;
  }
  return false;
}
