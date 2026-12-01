// RSS 2.0 / RSS 1.0(RDF) / Atom を共通の形に読み取る。サーバー/テスト共通(server-only を含めない)。
import { XMLParser } from "fast-xml-parser";
import { stripTags } from "../text/normalize";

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

/** Google アラート等の転送URL(https://www.google.com/url?...&url=元記事)から元記事のURLを取り出す */
export function unwrapRedirect(link: string): string {
  try {
    const u = new URL(link);
    if (/(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.pathname === "/url") {
      const target = u.searchParams.get("url") || u.searchParams.get("q");
      if (target && /^https?:\/\//.test(target)) return target;
    }
    // Bing ニュースの転送URL(/news/apiclick.aspx?...&url=元記事)
    if (/(^|\.)bing\.com$/.test(u.hostname) && /\/apiclick\.aspx$/i.test(u.pathname)) {
      const target = u.searchParams.get("url");
      if (target && /^https?:\/\//.test(target)) return target;
    }
  } catch {
    /* そのまま返す */
  }
  return link;
}

function atomLink(v: unknown): string {
  for (const l of asArray(v as Raw | Raw[])) {
    if (typeof l === "string") return l;
    const rel = String((l as Raw)["@_rel"] ?? "alternate");
    if (rel === "alternate" && (l as Raw)["@_href"]) return String((l as Raw)["@_href"]);
  }
  return "";
}

function parseAtom(feed: Raw): FeedItem[] {
  return asArray(feed.entry as Raw | Raw[])
    .map((e) => {
      const pub = text(e.published) || text(e.updated) || null;
      const date = pub ? new Date(pub) : null;
      return {
        title: stripTags(text(e.title)),
        link: unwrapRedirect(atomLink(e.link).trim()),
        description: stripTags(text(e.content) || text(e.summary)),
        pubDate: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
        sourceName: null,
      };
    })
    .filter((i) => i.title && i.link);
}

export function parseFeed(xml: string): FeedItem[] {
  const doc = parser.parse(xml) as Raw;
  if (doc.feed) return parseAtom(doc.feed as Raw);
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
        link: unwrapRedirect(text(it.link).trim()),
        description: stripTags(text(it.description)),
        pubDate: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
        sourceName: text(it.source) || text(it["News:Source"]) || null,
      };
    })
    .filter((i) => i.title && i.link);
}

