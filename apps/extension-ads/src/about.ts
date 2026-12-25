// What this extension is called and says of itself in a browser and in the stores. Its page on the site and its public
// repository say the same.
export const NAMES = {
  en: { name: "Competitor Ad Finder: Facebook, TikTok & Google Ads to Excel – DataXAPI", description: "Open a competitor's site, click once, and see the ads it runs on Facebook, TikTok, Google and LinkedIn: copy, dates, landing pages." },
  zh_CN: { name: "竞品广告查询：看对手在 Facebook、TikTok、Google 投了什么广告，导出 Excel – DataXAPI", description: "打开竞品官网或 Facebook 主页，点一下就查它在 Facebook、TikTok、Google、LinkedIn 投了什么广告：文案、落地页、投了多少天，导出 Excel。" },
} as const;
export const ABOUT = { gecko: "ads@dataxapi.com", title: "DataXAPI", source: "ads-extension" } as const;
