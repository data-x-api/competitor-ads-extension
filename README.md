# Competitor ad finder: see any brand's Facebook, TikTok and Google ads, export to Excel

**On a competitor's site, click this browser extension to see what it runs on Facebook, Instagram, Google, TikTok and LinkedIn.** It looks in the four public ad libraries at the same time and puts every ad in one table: headline, text, landing page, first day and days shown, with a link to the original. Download Excel or CSV, paste the table into a sheet, or copy it for your AI.

Data comes from [DataXAPI](https://dataxapi.com/?ref=gh-competitor-ads-extension), paid per use: 40 ads from each of the four libraries cost at most $0.02, and failed calls are not charged.

[Download](https://github.com/data-x-api/competitor-ads-extension/releases/download/v1.0.0/dataxapi-ads-chromium-1.0.0.zip) · [Get an account: free trial, no card](https://dataxapi.com/signin/?button=gh-competitor-ads-extension) · [About the extension](https://dataxapi.com/tools/competitor-ads/?ref=gh-competitor-ads-extension) · [中文](#中文)

![The search form in the side panel: a competitor's site, its name, four ad libraries, and the most it can cost beside the button](screenshots/en-1.png)

## Install it in three steps

1. Download [dataxapi-ads-chromium-1.0.0.zip](https://github.com/data-x-api/competitor-ads-extension/releases/download/v1.0.0/dataxapi-ads-chromium-1.0.0.zip) (116 KB) and unzip it. Keep the folder somewhere you won't delete it, such as Documents.
2. Open `chrome://extensions` (in Edge, `edge://extensions`), turn on Developer mode, click “Load unpacked” and choose the unzipped folder.
3. Click the puzzle icon in the toolbar and pin DataXAPI. Open a competitor's site, click the DataXAPI icon, sign in in the side panel and click Search.

The first time, click “Sign in to DataXAPI”, sign in by email or Google on the page that opens, and click Approve. The panel signs in by itself.

- Firefox 140 or later can load it for a session: download [dataxapi-ads-firefox-1.0.0.zip](https://github.com/data-x-api/competitor-ads-extension/releases/download/v1.0.0/dataxapi-ads-firefox-1.0.0.zip), leave it zipped, open `about:debugging`, click “This Firefox”, then “Load Temporary Add-on…”, and choose the zip. Load it again after you close Firefox.
- To update: unzip the new package into the same folder and click the reload button on DataXAPI's card. Your sign-in and exports stay.

## A real search

hubspot.com on 2026-12-25, 40 ads asked of each library. It took about 20 seconds and $0.014, and brought 125 ads that HubSpot runs or that lead to its site. Six of them:

```csv
Ad library,Format,Headline,Landing page,First shown,Days shown,Ads with this copy
Meta,Video,"1,000+ Free AI Prompts",offers.hubspot.com/ai-prompts,2026-06-22,186,12
Meta,Image,Social Media Content Calendar,offers.hubspot.com/social-media-content-calendar-cr032,2026-06-22,186,2
Meta,Image,Google Ads in HubSpot,hubspot.com/google-ads,2026-12-10,15,3
LinkedIn,Image,Be ready for agent buyers,agentfirst.ai,2026-12-16,9,3
LinkedIn,Image,Download for free,offers.hubspot.com/agent-ready-business-playbook,2026-12-21,4,3
Google,Text,,,2022-05-05,1695,
```

The ads for free prompts and templates have run since June, one copy of them in 12 ads: a sign that they work. The product ads are two weeks old.

![Ads ordered by days shown, with how many ads share the same copy](screenshots/en-3.png)

The brand and ads in the pictures are made up; the prices are real.

## What each library shows, and what it costs

At the [current prices](https://dataxapi.com/pricing/?ref=gh-competitor-ads-extension); each is the most that is charged.

| Ad library | How the brand is found | What you see of each ad | 40 ads cost |
| --- | --- | --- | --- |
| Meta (Facebook, Instagram) | The page of exactly that name with the most likes, or the Facebook page you give | Headline, text, button, landing page, first and last day, placements, whether it still runs, image and video links | $0.006 |
| Google (Search, YouTube, display) | Every ad that leads to the site's domain; by name alone, the company registered under it | Format, first and last day, a picture of the ad, who pays for it | $0.002 |
| TikTok (Europe, UK, Brazil, Turkey) | By company name | Headline, first and last day, range of people reached, video link | $0.008 |
| LinkedIn | By company name | Headline, text, landing page, first and last day, range of impressions, locations and languages targeted | $0.004 |

- **Start from** a website, a Facebook page, an advertiser's page in Meta's ad library, or just a name.
- **Country**: limit the search to ads shown in one country. TikTok's public library covers Europe, the UK, Brazil and Turkey.
- **Stopped ads**: include the ads Meta no longer runs. The table says which still do.
- **Other companies**: ads are listed by advertiser. Names that don't match the brand are left unticked, and only ticked ones are exported.

## Charges, stopping, privacy

- Each request is charged to your DataXAPI balance; no subscription. The smallest top-up is $10 and the balance doesn't expire.
- The most a search can cost stands beside the button. It never goes over.
- Stop at any time. After a lost connection or a closed panel, open the search under Recent and click Continue; what was charged is not charged again.
- It reads the address of the current page only when you click its icon or “Use this page”, never the page itself. When you click Search, it sends the brand's name, the site's domain or the Facebook page's address to DataXAPI. Your ad accounts are never used, and the brand isn't told.
- Your key and last 10 searches stay on your computer; searches are deleted after 7 days. [Privacy policy](https://dataxapi.com/privacy/?ref=gh-competitor-ads-extension).
- Its only permissions: the address of the current tab when you click, storage on your computer, the side panel, and `api.dataxapi.com`.

## From a script or an AI

The same key and prices work over the API and MCP: [ad data APIs](https://dataxapi.com/categories/ads/?ref=gh-competitor-ads-extension), [Meta Ad Library](https://dataxapi.com/answers/meta-ad-library-api/?ref=gh-competitor-ads-extension), [Google Ads Transparency Center](https://dataxapi.com/answers/google-ads-transparency-center-api/?ref=gh-competitor-ads-extension), [TikTok Ad Library](https://dataxapi.com/answers/tiktok-ad-library-bulk-search/?ref=gh-competitor-ads-extension), [LinkedIn Ad Library](https://dataxapi.com/answers/linkedin-ad-library-api/?ref=gh-competitor-ads-extension).

## Build it

Node 24 and npm 11:

```bash
git clone https://github.com/data-x-api/competitor-ads-extension && cd competitor-ads-extension
npm ci && npm run build
```

The packages are in `apps/extension-ads/dist`, identical file by file to those of v1.0.0. The extension's own code is in `apps/extension-ads/src`: `libraries.ts` is the table of the ad libraries and columns, `brand.ts` tells a brand from an address, `run.ts` fetches, `panel.ts` is the side panel. Signing in, paying and writing tables are in `apps/extension/src`. There are no third-party libraries.

## 中文

**怎么看竞品在 Facebook、TikTok、Google 上投了什么广告？** 打开它的官网，点一下这个浏览器插件。它同时去 Meta、Google、TikTok、LinkedIn 四个公开广告库里查，把标题、正文、落地页、开始日期和投放天数列成一张表，每条都有原广告链接，导出 Excel。四个广告库各取 40 条，最多 $0.02，失败不收费。

[下载插件](https://github.com/data-x-api/competitor-ads-extension/releases/download/v1.0.0/dataxapi-ads-chromium-1.0.0.zip) · [拿一个账户，免费试用，不用绑卡](https://dataxapi.com/zh/signin/?button=gh-competitor-ads-extension) · [介绍页](https://dataxapi.com/zh/tools/competitor-ads/?ref=gh-competitor-ads-extension)

![侧边栏里的查询表：竞品官网、品牌名、四个广告库，按钮旁边写着最多多少钱](screenshots/zh-1.png)

### 三步装好

1. 下载 [dataxapi-ads-chromium-1.0.0.zip](https://github.com/data-x-api/competitor-ads-extension/releases/download/v1.0.0/dataxapi-ads-chromium-1.0.0.zip)（116 KB），解压。解压出的文件夹放在不会删的地方，比如“文稿”。
2. 打开 `chrome://extensions`（Edge 是 `edge://extensions`），打开“开发者模式”，点“加载未打包的扩展程序”，选刚才解压出的文件夹。旧版 Chrome 上这个按钮叫“加载已解压的扩展程序”，Edge 上叫“加载解压缩的扩展”。
3. 点工具栏上的拼图图标，把 DataXAPI 固定住。打开一个竞品的官网，点一下 DataXAPI 图标，在侧边栏里登录，再点“开始查”。

打不开 GitHub 的话，从官网下载同一个包：[https://dataxapi.com/extension/dataxapi-ads-chromium-1.0.0.zip](https://dataxapi.com/extension/dataxapi-ads-chromium-1.0.0.zip)。

- Firefox 140 以上可以临时装：下载 [dataxapi-ads-firefox-1.0.0.zip](https://github.com/data-x-api/competitor-ads-extension/releases/download/v1.0.0/dataxapi-ads-firefox-1.0.0.zip)，不用解压。打开 `about:debugging`，点“此 Firefox”，再点“临时加载附加组件…”，选这个 zip。关掉 Firefox 后要重新加载一次。
- 换新版：把新包解压到原来的文件夹，在扩展程序页点一下 DataXAPI 卡片上的重新加载按钮。登录和导出记录都还在。

### 各能看到什么，多少钱

按[现行目录价](https://dataxapi.com/zh/pricing/?ref=gh-competitor-ads-extension)算，是这次最多会扣的钱。

| 广告库 | 怎么找到这个品牌 | 每条广告能看到 | 取 40 条 |
| --- | --- | --- | --- |
| Meta（Facebook、Instagram） | 名字完全一样、点赞最多的主页；给了 Facebook 主页就直接查它 | 标题、正文、按钮、落地页、投放起止、投放位置、还在不在投、图片和视频链接 | $0.006 |
| Google（搜索、YouTube、展示广告） | 所有投向官网域名的广告；只给名字时，找同名的注册公司 | 形式、投放起止、广告图、是谁投的 | $0.002 |
| TikTok（欧洲、英国、巴西、土耳其） | 按公司名 | 标题、投放起止、触达人数区间、视频链接 | $0.008 |
| LinkedIn | 按公司名 | 标题、正文、落地页、投放起止、展示次数区间、定向的地区和语言 | $0.004 |

### 收费和隐私

- 按次从 DataXAPI 余额里扣，不是包月。最低充 $10，余额不过期。点“开始查”前写着最多多少钱，扣到就停。
- 随时可以停。在“最近查过”里点“接着取”，扣过的部分不会再扣一次。
- 只在你点图标或“读取当前页”时读网址，不读页面内容。点“开始查”后，发给 DataXAPI 的只有品牌名、官网域名或 Facebook 主页的地址。用不到你的广告账户。
- Key 和最近 10 次查询存在你的电脑上，结果 7 天后自动删除。[隐私政策](https://dataxapi.com/zh/privacy/?ref=gh-competitor-ads-extension)。

## License

MIT. An independent product, not affiliated with Meta, Google, TikTok or LinkedIn.
