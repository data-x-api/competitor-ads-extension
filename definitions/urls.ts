// The addresses of dataxapi.com that the extension links to.
export const SITE_ORIGIN = "https://dataxapi.com";
export const LANGS = ["en", "zh"] as const;
export type Lang = (typeof LANGS)[number];
const prefix = (lang: Lang): string => (lang === "en" ? "" : `/${lang}`);
export const sitePath = (lang: Lang, path: string): string => `${prefix(lang)}${path}`;
export const CONSOLE_PAGES = ["overview", "catalog", "playground", "calls", "keys", "connect", "billing", "settings", "link", "authorize"] as const;
export type ConsolePage = (typeof CONSOLE_PAGES)[number];
export const consoleUrl = (page: ConsolePage, lang: Lang): string => sitePath(lang, page === "overview" ? "/console/" : `/console/${page}/`);
export const LEGAL_PAGES = ["terms", "privacy", "acceptable-use"] as const;
export type LegalPage = (typeof LEGAL_PAGES)[number];
export const legalUrl = (page: LegalPage, lang: Lang): string => sitePath(lang, `/${page}/`);
