import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeCandidates } from "../src/lib/sources/merge";
import { searchDemo } from "../src/lib/sources/demo";
import { generateDemo } from "../src/lib/generate/demo";
import { xWeightedLength, composeLinkPost } from "../src/lib/text/xLength";
import { lintPost } from "../src/lib/text/lint";
import { candidateIdFor, normalizeUrl, queryTerms, stripSourceSuffix } from "../src/lib/text/normalize";
import { addDays, mondayOf, nextOpenDate } from "../src/lib/text/dates";
import type { Candidate } from "../src/lib/types";

function article(url: string, title: string, q: string, summary = ""): Candidate {
  return {
    id: candidateIdFor(url),
    kind: "article",
    title,
    source: "媒体",
    publishedAt: "2026-11-29T00:00:00.000Z",
    summary,
    url,
    provider: "google_news",
    contentLevel: summary ? "summary" : "headline",
    isDemo: false,
    matchedQueries: [q],
  };
}

function post(id: string, text: string, linked?: string): Candidate {
  const url = `https://x.com/someone/status/${id}`;
  return {
    id: candidateIdFor(url),
    kind: "x",
    title: text.slice(0, 20),
    source: "someone",
    publishedAt: "2026-11-30T00:00:00.000Z",
    summary: text,
    url,
    xPost: { id, url, authorName: "someone", authorHandle: "someone", text, createdAt: null },
    linkedArticleUrl: linked,
    provider: "x_api",
    contentLevel: "post",
    isDemo: false,
    matchedQueries: ["採用"],
  };
}

test("同じ記事が複数の検索語・媒体に該当しても1件にまとめる", () => {
  const a1 = article("https://example.jp/news/1?utm_source=x", "内定辞退の理由、最多は待遇の不一致", "内定辞退");
  const a2 = article("https://www.example.jp/news/1/", "内定辞退の理由、最多は待遇の不一致", "採用市場", "概要あり");
  const a3 = article("https://other.jp/a", "内定辞退の理由、最多は待遇の不一致", "採用");
  const merged = mergeCandidates([[a1], [a2, a3]]);
  assert.equal(merged.length, 1);
  assert.deepEqual(new Set(merged[0].matchedQueries), new Set(["内定辞退", "採用市場", "採用"]));
  assert.equal(merged[0].summary, "概要あり");
});

test("記事を紹介したX投稿はURL一致で記事に紐づき、単独では表示しない", () => {
  const a = article("https://example.jp/news/2", "飲食店の人手不足で時短営業が広がる", "飲食");
  const p = post("100", "この記事、考えたい。 https://t.co/xyz", "https://example.jp/news/2?utm_medium=social");
  const merged = mergeCandidates([[a], [p]]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].xPost?.id, "100");
});

test("URLが無くても、投稿本文に記事見出しが含まれていれば紐づける", () => {
  const a = article("https://example.jp/news/3", "中小企業の生成AI活用、議事録から始める例が多数", "生成AI");
  const p = post("200", "中小企業の生成AI活用、議事録から始める例が多数 という記事。現実的。");
  const unrelated = post("201", "今日は寒い");
  const merged = mergeCandidates([[a], [p, unrelated]]);
  assert.equal(merged.length, 2);
  assert.equal(merged.find((c) => c.kind === "article")?.xPost?.id, "200");
});

test("Xの文字数: 全角2・半角1・URLは23", () => {
  assert.equal(xWeightedLength("あいう"), 6);
  assert.equal(xWeightedLength("abc"), 3);
  assert.equal(xWeightedLength(composeLinkPost("あ", "https://example.com/very/long/path?x=1")), 2 + 2 + 23);
});

test("表現チェック: 定型句・ハッシュタグ・絵文字・長い転載・文字数超過", () => {
  const summary = "飲食店の人手不足が深刻化しており、営業時間を短縮する店舗が全国で広がっているという調査結果が公表された。";
  const issues = lintPost(`非常に興味深いです。${summary} #採用 🙂`, { sourceTexts: [summary], fullPost: "あ".repeat(141) });
  const codes = issues.map((i) => i.code).sort();
  assert.deepEqual(codes, ["cliche", "emoji", "hashtag", "long_quote", "too_long"].sort());
  assert.deepEqual(lintPost("短い意見です。", { sourceTexts: [summary], fullPost: "短い意見です。" }), []);
});

test("デモ生成: 自分の一言が無いとCは「現場で確認したい問い」になり、体験を作らない", () => {
  const [c] = searchDemo("内定辞退");
  const v = generateDemo(c, "");
  assert.deepEqual(v.map((x) => x.angle), ["A", "B", "C"]);
  assert.equal(v[2].label, "現場で確認したい問い");
  assert.ok(!/私|自分は|弊社では/.test(v.map((x) => x.body).join("")));
  const withNote = generateDemo(c, "内定を出した日に、店舗見学の日程まで決める提案をしている");
  assert.equal(withNote[2].label, "自分の経験や判断とどうつながるか");
  assert.ok(withNote[2].body.includes("店舗見学の日程まで決める提案"));
});

test("テーマを変えると候補もコメントも変わる(採用市場 / 生成AI)", () => {
  const hr = searchDemo("採用市場");
  const ai = searchDemo("生成AI");
  assert.ok(hr.length > 0 && ai.length > 0);
  assert.ok(hr.every((c) => !ai.some((a) => a.id === c.id)));
  const hrText = generateDemo(hr[0], "").map((v) => v.body).join();
  const aiText = generateDemo(ai[0], "").map((v) => v.body).join();
  assert.notEqual(hrText, aiText);
  assert.ok(aiText.includes("業務"));
  assert.ok(hrText.includes("応募"));
  assert.ok(ai.every((c) => c.isDemo));
});

test("正規化と検索語の分割", () => {
  assert.equal(normalizeUrl("http://www.Example.com/a/?utm_source=x&id=2#top"), "https://example.com/a?id=2");
  assert.equal(normalizeUrl("https://twitter.com/a/status/1"), "https://x.com/a/status/1");
  assert.deepEqual(queryTerms("飲食店の人手不足"), ["飲食店", "人手不足"]);
  assert.equal(stripSourceSuffix("見出しがここに入ります - 日本経済新聞", "日本経済新聞"), "見出しがここに入ります");
});

test("週と予定日", () => {
  assert.equal(mondayOf("2026-11-30"), "2026-11-30");
  assert.equal(mondayOf("2026-12-06"), "2026-11-30");
  assert.equal(addDays("2026-11-30", 7), "2026-12-07");
  assert.equal(nextOpenDate(["2026-12-01", "2026-12-02"], "2026-11-30"), "2026-12-03");
});

test("Xの投稿画面URL(Web Intent): 記事リンクは記事URL、引用は元投稿URLを添える", async () => {
  const { xIntentUrl } = await import("../src/lib/client/postActions");
  const [c] = searchDemo("内定辞退");
  const link = new URL(xIntentUrl({ format: "link", body: "本文です\n2行目", linkUrl: "https://example.jp/a?x=1&y=2", candidate: c })!);
  assert.equal(link.origin + link.pathname, "https://x.com/intent/tweet");
  assert.equal(link.searchParams.get("text"), "本文です\n2行目");
  assert.equal(link.searchParams.get("url"), "https://example.jp/a?x=1&y=2");
  const quote = new URL(xIntentUrl({ format: "quote", body: "コメント", linkUrl: "", candidate: c })!);
  assert.equal(quote.searchParams.get("url"), c.xPost!.url);
  assert.equal(xIntentUrl({ format: "link", body: "  ", linkUrl: "https://example.jp", candidate: c }), null);
});

test("関連ワード: テーマから初期候補を出し、重複・上限を整える", async () => {
  const { suggestRelated, cleanRelated, MAX_RELATED } = await import("../src/lib/sources/related");
  assert.ok(suggestRelated("採用市場").includes("有効求人倍率"));
  assert.ok(suggestRelated("生成AI").length > 0);
  assert.ok(suggestRelated("飲食店の人手不足").some((w) => w.includes("外食")));
  assert.deepEqual(suggestRelated("天気予報"), []);
  assert.deepEqual(cleanRelated(["a", " a ", "", "採用市場", "b"], "採用市場"), ["a", "b"]);
  assert.equal(cleanRelated(Array.from({ length: 10 }, (_, i) => `w${i}`), "q").length, MAX_RELATED);
});

test("元記事の読み取り結果: 形式どおりなら事実を取り出し、見つからなければ空にする", async () => {
  const { parseResearch } = await import("../src/lib/generate/shared");
  const ok = parseResearch(
    "読みました。\nFOUND: yes\nURL: https://example.jp/news/1?x=1\nTITLE: 内定辞退の理由、最多は待遇\nFACTS:\n- 調査は11月に実施\n- 回答者は2000人\n・辞退理由の1位は待遇の不一致\n",
  );
  assert.equal(ok.found, true);
  assert.equal(ok.sourceUrl, "https://example.jp/news/1?x=1");
  assert.equal(ok.sourceTitle, "内定辞退の理由、最多は待遇");
  assert.deepEqual(ok.facts, ["調査は11月に実施", "回答者は2000人", "辞退理由の1位は待遇の不一致"]);
  const ng = parseResearch("FOUND: no\nURL: \nTITLE:\nFACTS:\n");
  assert.equal(ng.found, false);
  assert.deepEqual(ng.facts, []);
  assert.equal(parseResearch("FOUND: yes\nFACTS:\n").found, false, "事実が0個なら見つからなかった扱い");
});

test("AI Web検索の回答: JSONから記事候補を作り、URLのないもの・重複を除く", async () => {
  const { parseAiSearch } = await import("../src/lib/sources/aiSearchParse");
  const text = [
    "見つかった記事です。",
    "```json",
    JSON.stringify([
      { title: "転職者の賃金、前年比で上昇", source: "日本経済新聞", date: "2026-11-28", url: "https://www.nikkei.com/article/1", summary: "転職で賃金が上がった人の割合が増えた。", query: "転職市場" },
      { title: "URLなし", source: "x", date: "", url: "", summary: "" },
      { title: "転職者の賃金、前年比で上昇", source: "日本経済新聞", date: "2026-11-28", url: "https://www.nikkei.com/article/1", summary: "", query: "転職" },
      { title: "日付の形式が違う", source: "", date: "2026年11月3日", url: "https://example.jp/a", summary: "", query: "知らない語" },
    ]),
    "```",
  ].join("\n");
  const items = parseAiSearch(text, "転職", ["転職市場"]);
  assert.equal(items.length, 2);
  assert.equal(items[0].provider, "ai_search");
  assert.deepEqual(items[0].matchedQueries, ["転職市場"]);
  assert.equal(items[0].publishedAt, "2026-11-28T00:00:00.000Z");
  assert.equal(items[1].source, "example.jp", "媒体名がなければドメイン名");
  assert.equal(items[1].publishedAt, "2026-11-03T00:00:00.000Z");
  assert.deepEqual(items[1].matchedQueries, ["転職"], "一覧にない語は検索語として扱う");
  assert.deepEqual(parseAiSearch("見つかりませんでした", "転職", []), []);
});

test("Googleアラート(Atom): 転送URLから元記事のURLを取り出し、見出しのタグを外す", async () => {
  const { parseFeed, unwrapRedirect } = await import("../src/lib/sources/feedParse");
  const atom = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom"><title>Google アラート - 内定辞退</title>
<entry><id>tag:google.com,2013:googlealerts/feed:1</id>
<title type="html">&lt;b&gt;内定辞退&lt;/b&gt;が過去最多に</title>
<link href="https://www.google.com/url?rct=j&amp;sa=t&amp;url=https://www.example.jp/news/123&amp;ct=ga&amp;cd=CAI&amp;usg=AOv" />
<published>2026-11-30T03:00:00Z</published><updated>2026-11-30T03:00:00Z</updated>
<content type="html">企業の&lt;b&gt;内定辞退&lt;/b&gt;率が上昇したと発表。</content></entry></feed>`;
  const items = parseFeed(atom);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "内定辞退 が過去最多に");
  assert.equal(items[0].link, "https://www.example.jp/news/123");
  assert.equal(items[0].description, "企業の 内定辞退 率が上昇したと発表。");
  assert.equal(items[0].pubDate, "2026-11-30T03:00:00.000Z");
  assert.equal(unwrapRedirect("https://example.jp/a"), "https://example.jp/a");
});

test("Bing ニュースRSS: 転送URLから元記事URL、媒体名、要点を取り出す", async () => {
  const { parseFeed } = await import("../src/lib/sources/feedParse");
  const rss = `<?xml version="1.0" encoding="utf-8" ?><rss version="2.0" xmlns:News="https://www.bing.com/news/search?q=x&amp;format=rss"><channel><title>転職 - Bing</title>
<item><title>若者はなぜ東京へ転職？</title><link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;aid=&amp;tid=abc&amp;url=https%3a%2f%2fwww.asahi.com%2farticles%2fAST1.html&amp;c=1&amp;mkt=ja-jp</link>
<description>地方から東京へ転職した20代は、人間関係や社風を退職理由に挙げている。</description><pubDate>Mon, 30 Nov 2026 16:00:00 GMT</pubDate><News:Source>朝日新聞デジタル</News:Source></item>
</channel></rss>`;
  const [item] = parseFeed(rss);
  assert.equal(item.link, "https://www.asahi.com/articles/AST1.html");
  assert.equal(item.sourceName, "朝日新聞デジタル");
  assert.ok(item.description.startsWith("地方から東京へ転職した20代"));
  assert.equal(item.pubDate, "2026-11-30T16:00:00.000Z");
});
