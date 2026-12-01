// サーバー専用の設定。APIキーはここでのみ読み、ブラウザへは「接続しているか」だけを返す。
import "server-only";
import path from "node:path";
import type { ProviderId } from "./types";

export const DEFAULT_MODEL = "claude-opus-5-5";

export function anthropicKey(): string | null {
  return process.env.ANTHROPIC_API_KEY?.trim() || null;
}

export function claudeModel(): string {
  return process.env.EDITORIAL_CLAUDE_MODEL?.trim() || DEFAULT_MODEL;
}

/** 記事のAI Web検索に使うモデル(未指定なら生成と同じモデル) */
export function searchModel(): string {
  return process.env.EDITORIAL_SEARCH_MODEL?.trim() || claudeModel();
}

export function xBearerToken(): string | null {
  return process.env.X_BEARER_TOKEN?.trim() || null;
}

export function xMaxResults(): number {
  const n = Number(process.env.X_SEARCH_MAX_RESULTS || 10);
  if (!Number.isFinite(n)) return 10;
  return Math.min(100, Math.max(10, Math.round(n)));
}

export function dataFile(): string {
  const p = process.env.EDITORIAL_DATA_FILE?.trim();
  return p ? path.resolve(p) : path.join(process.cwd(), "data", "editorial.json");
}

export interface FeedDef {
  id: ProviderId;
  label: string;
  /** 検索語を入れてURLを作る(検索型)か、固定フィードを語で絞り込むか */
  type: "search" | "filter";
  url: string | ((query: string) => string);
  note: string;
}

export const FEEDS: FeedDef[] = [
  {
    id: "bing_news",
    label: "Bing ニュース検索",
    type: "search",
    url: (q) =>
      `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&setlang=ja&cc=JP&mkt=ja-JP`,
    note: "国内の新聞・専門メディア・企業発表を横断検索。見出し・媒体名・日付・要点を取得。個人ブログ(note等)は除外。サーバーからも取得できる。",
  },
  {
    id: "google_news",
    label: "Google ニュース検索",
    type: "search",
    url: (q) => `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=ja&gl=JP&ceid=JP:ja`,
    note: "国内の新聞・専門メディアを横断検索。取得できるのは見出し・媒体名・日付のみ(要点なし)。RSSの利用条件は個人のフィードリーダー用途。",
  },
  {
    id: "itmedia_business",
    label: "ITmedia ビジネスオンライン",
    type: "filter",
    url: "https://rss.itmedia.co.jp/rss/2.0/business.xml",
    note: "最新記事一覧から検索語を含む記事を抽出。概要あり。",
  },
  {
    id: "itmedia_aiplus",
    label: "ITmedia AI+",
    type: "filter",
    url: "https://rss.itmedia.co.jp/rss/2.0/aiplus.xml",
    note: "最新記事一覧から検索語を含む記事を抽出。概要あり。",
  },
  {
    id: "yahoo_business",
    label: "Yahoo!ニュース(経済)",
    type: "filter",
    url: "https://news.yahoo.co.jp/rss/categories/business.xml",
    note: "経済カテゴリの最新記事(約50件)から検索語を含むものを抽出。概要あり。",
  },
  {
    id: "toyokeizai",
    label: "東洋経済オンライン",
    type: "filter",
    url: "https://toyokeizai.net/list/feed/rss",
    note: "最新記事一覧から検索語を含む記事を抽出。概要あり。",
  },
  {
    id: "diamond",
    label: "ダイヤモンド・オンライン",
    type: "filter",
    url: "https://diamond.jp/list/feed/rss/dol",
    note: "最新記事一覧から検索語を含む記事を抽出。概要あり。",
  },
  {
    id: "president",
    label: "PRESIDENT Online",
    type: "filter",
    url: "https://president.jp/list/rss",
    note: "最新記事一覧から検索語を含む記事を抽出。概要あり。",
  },
  {
    id: "businessinsider",
    label: "Business Insider Japan",
    type: "filter",
    url: "https://www.businessinsider.jp/feed/index.xml",
    note: "最新記事一覧から検索語を含む記事を抽出。概要あり。",
  },
  {
    id: "prtimes",
    label: "PR TIMES",
    type: "filter",
    url: "https://prtimes.jp/index.rdf",
    note: "最新プレスリリースから検索語を含むものを抽出。企業調査・発表の確認用。概要あり。",
  },
];

export function enabledFeeds(): FeedDef[] {
  const disabled = new Set(
    (process.env.EDITORIAL_DISABLED_FEEDS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
  return FEEDS.filter((f) => !disabled.has(f.id));
}

export const FETCH_TIMEOUT_MS = 12_000;
export const USER_AGENT = "LIFTER-Editorial/0.1 (+personal feed reader)";
