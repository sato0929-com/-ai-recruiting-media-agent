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
import { fetchText } from "./http";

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

export async function searchFeed(feed: FeedDef, query: string, limit = 20): Promise<Candidate[]> {
  const url = typeof feed.url === "function" ? feed.url(query) : feed.url;
  const { text: xml } = await fetchText(url, { headers: { Accept: "application/rss+xml, application/xml, text/xml" } });
  const items = parseFeed(xml);
  const terms = queryTerms(query);

  const filtered =
    feed.type === "search"
      ? items
      : items.filter((i) => matchesAllTerms(`${i.title} ${i.description}`, terms));

  return filtered.slice(0, limit).map((i): Candidate => {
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
      matchedQueries: [query],
    };
  });
}
