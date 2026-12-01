// 公開RSS/RDFフィードから記事候補を作る。
import "server-only";
import { XMLParser } from "fast-xml-parser";
import type { FeedDef } from "../config";
import type { Candidate } from "../types";
import {
  candidateIdFor,
  matchesAllTerms,
  queryTerms,
  stripSourceSuffix,
  stripTags,
  truncate,
} from "../text/normalize";
import { fetchText, SourceError } from "./http";

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  processEntities: true,
  htmlEntities: true,
});

type Raw = Record<string, unknown>;

function text(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string" || typeof v === "number") return String(v);
  if (typeof v === "object" && "#text" in (v as Raw)) return String((v as Raw)["#text"] ?? "");
  return "";
}

function asArray<T>(v: T | T[] | undefined): T[] {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

export interface FeedItem {
  title: string;
  link: string;
  description: string;
  pubDate: string | null;
  sourceName: string | null;
}

export function parseFeed(xml: string): FeedItem[] {
  const doc = parser.parse(xml) as Raw;
  const rss = doc.rss as Raw | undefined;
  const rdf = doc["rdf:RDF"] as Raw | undefined;
  const items: Raw[] = rss
    ? asArray((rss.channel as Raw)?.item as Raw | Raw[])
    : rdf
      ? asArray(rdf.item as Raw | Raw[])
      : [];
  return items
    .map((it) => {
      const pub = text(it.pubDate) || text(it["dc:date"]) || null;
      const date = pub ? new Date(pub) : null;
      return {
        title: stripTags(text(it.title)),
        link: text(it.link).trim(),
        description: stripTags(text(it.description)),
        pubDate: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
        sourceName: text(it.source) || null,
      };
    })
    .filter((i) => i.title && i.link);
}

const ACCEPT = { Accept: "application/rss+xml, application/xml, text/xml" };

// 同じフィードを短時間に何度も取りに行かない(アクセス制限を受けにくくし、表示も速くする)
const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; xml: string }>();

async function fetchFeedXml(url: string): Promise<string> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.xml;
  const { text } = await fetchText(url, { headers: ACCEPT });
  // フィードではない応答(アクセス制限・確認ページなど)を「0件」と取り違えない
  if (!/<rss[\s>]|<rdf:RDF[\s>]|<feed[\s>]/.test(text.slice(0, 2000))) {
    console.warn(`[sources] not a feed: ${new URL(url).host}`);
    throw new SourceError("フィードではない応答が返りました(アクセス制限の可能性)");
  }
  cache.set(url, { at: Date.now(), xml: text });
  if (cache.size > 300) cache.delete(cache.keys().next().value as string);
  return text;
}

/** 同時に送るリクエスト数を絞って順に実行する */
async function mapLimited<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        results[i] = { status: "fulfilled", value: await fn(items[i], i) };
      } catch (reason) {
        results[i] = { status: "rejected", reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

// 取得を拒否された媒体(HTTP 503/429)には、しばらく問い合わせない
const BLOCK_MS = 60 * 60 * 1000;
const blockedUntil = new Map<string, number>();

/** 検索語1つ+関連ワードで、1つの媒体を検索する。関連ワードの取得に一部失敗しても、取れた分は返す。 */
export async function searchFeedTerms(
  feed: FeedDef,
  query: string,
  related: string[],
  limits = { main: 40, related: 15, filter: 30 },
): Promise<Candidate[]> {
  const until = blockedUntil.get(feed.id) ?? 0;
  if (Date.now() < until) {
    throw new SourceError("サーバーからの取得を拒否されているため、しばらく使いません", 503);
  }
  try {
    return await searchFeedTermsInner(feed, query, related, limits);
  } catch (e) {
    if (e instanceof SourceError && (e.status === 503 || e.status === 429)) blockedUntil.set(feed.id, Date.now() + BLOCK_MS);
    throw e;
  }
}

async function searchFeedTermsInner(
  feed: FeedDef,
  query: string,
  related: string[],
  limits: { main: number; related: number; filter: number },
): Promise<Candidate[]> {
  if (feed.type === "search") {
    const terms = [query, ...related];
    const results = await mapLimited(terms, 2, async (term, i) => {
        const url = (feed.url as (q: string) => string)(term);
        const xml = await fetchFeedXml(url);
        return parseFeed(xml)
          .slice(0, i === 0 ? limits.main : limits.related)
          .map((item) => toCandidate(feed, item, [term]));
    });
    const ok = results.filter((r): r is PromiseFulfilledResult<Candidate[]> => r.status === "fulfilled");
    if (ok.length === 0) throw (results[0] as PromiseRejectedResult).reason;
    return ok.flatMap((r) => r.value);
  }
  // 固定フィードは1回だけ取得し、検索語・関連ワードのどれかを含む記事を拾う
  const xml = await fetchFeedXml(feed.url as string);
  const terms = [query, ...related].map((t) => ({ t, parts: queryTerms(t) }));
  return parseFeed(xml)
    .map((item) => {
      const hay = `${item.title} ${item.description}`;
      return { item, matched: terms.filter(({ parts }) => matchesAllTerms(hay, parts)).map(({ t }) => t) };
    })
    .filter(({ matched }) => matched.length > 0)
    .slice(0, limits.filter)
    .map(({ item, matched }) => toCandidate(feed, item, matched));
}

export async function searchFeed(feed: FeedDef, query: string, limit = 20): Promise<Candidate[]> {
  return (await searchFeedTerms(feed, query, [], { main: limit, related: 0, filter: limit })).slice(0, limit);
}

function toCandidate(feed: FeedDef, i: FeedItem, matchedQueries: string[]): Candidate {
  const source = i.sourceName || feed.label;
  const title = feed.id === "google_news" ? stripSourceSuffix(i.title, i.sourceName ?? undefined) : i.title;
  // Google ニュースの description は見出しの繰り返しなので要点として使わない
  const summary = feed.id === "google_news" ? "" : truncate(i.description, 180);
  return {
    id: candidateIdFor(i.link),
    kind: "article",
    title,
    source,
    publishedAt: i.pubDate,
    summary,
    url: i.link,
    provider: feed.id,
    contentLevel: summary ? "summary" : "headline",
    isDemo: false,
    matchedQueries,
  };
}
