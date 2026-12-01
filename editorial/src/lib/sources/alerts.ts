// Googleアラート(Google公式のRSSリーダー向け配信)からテーマの新着記事を読む。無料。
// アラートはテーマごとに本人が作成し、配信先「RSSフィード」のURLをテーマに登録する。
import "server-only";
import type { Candidate } from "../types";
import { candidateIdFor, truncate } from "../text/normalize";
import { fetchFeedXml, parseFeed } from "./feeds";

export const ALERT_FEED_PREFIX = "https://www.google.com/alerts/feeds/";

/** 登録できるのは Googleアラートのフィードだけ(任意のURLをサーバーから取りに行かない) */
export function isAlertFeedUrl(url: string): boolean {
  return url.startsWith(ALERT_FEED_PREFIX) && /^https:\/\/www\.google\.com\/alerts\/feeds\/[0-9]+\/[0-9]+$/.test(url.trim());
}

function hostName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export async function readAlerts(urls: string[], query: string): Promise<Candidate[]> {
  const results = await Promise.allSettled(urls.filter(isAlertFeedUrl).map((u) => fetchFeedXml(u)));
  const ok = results.filter((r): r is PromiseFulfilledResult<string> => r.status === "fulfilled");
  if (ok.length === 0 && results.length > 0) throw (results[0] as PromiseRejectedResult).reason;
  return ok.flatMap((r) =>
    parseFeed(r.value).map((i): Candidate => {
      const summary = truncate(i.description, 180);
      return {
        id: candidateIdFor(i.link),
        kind: "article",
        title: i.title,
        source: hostName(i.link) || "Googleアラート",
        publishedAt: i.pubDate,
        summary,
        url: i.link,
        provider: "google_alerts",
        contentLevel: summary ? "summary" : "headline",
        isDemo: false,
        matchedQueries: [query],
      };
    }),
  );
}
