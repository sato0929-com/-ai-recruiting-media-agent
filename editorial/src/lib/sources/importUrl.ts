// URLを貼り付けて候補にする(手動フロー)。
// - X投稿URL: 公式oEmbed(鍵不要)で本文と投稿者を取得
// - 記事URL: ページのメタ情報(og:title / og:description など)を取得
import "server-only";
import type { Candidate } from "../types";
import { candidateIdFor, decodeEntities, normalizeUrl, stripTags, truncate } from "../text/normalize";
import { fetchText, SourceError } from "./http";

const X_STATUS_RE = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status\/(\d+)/;

export async function importFromUrl(rawUrl: string): Promise<Candidate> {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    throw new SourceError("URLの形式が正しくありません");
  }
  if (!/^https?:$/.test(url.protocol)) throw new SourceError("http(s)のURLを入力してください");
  const m = url.toString().match(X_STATUS_RE);
  if (m) return importXPost(m[1], m[2]);
  return importArticle(url.toString());
}

async function importXPost(handle: string, id: string): Promise<Candidate> {
  const postUrl = `https://x.com/${handle}/status/${id}`;
  const { text } = await fetchText(
    `https://publish.twitter.com/oembed?url=${encodeURIComponent(postUrl)}&omit_script=1&dnt=true&lang=ja`,
  );
  const data = JSON.parse(text) as { author_name?: string; author_url?: string; html?: string };
  const html = data.html ?? "";
  const p = html.match(/<p[^>]*>([\s\S]*?)<\/p>/);
  const body = p
    ? decodeEntities(p[1].replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, ""))
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
    : "";
  const dateMatch = html.match(/<a[^>]*>([^<]*\d{4}[^<]*)<\/a>\s*<\/blockquote>/);
  const authorHandle = data.author_url?.split("/").pop() || handle;
  const linkInPost = [...html.matchAll(/href="(https?:\/\/[^"]+)"/g)]
    .map((x) => decodeEntities(x[1]))
    .find((h) => !/(x|twitter)\.com\//.test(h) && !/t\.co\//.test(h));
  const firstLine = body.split("\n").find((l) => l.trim()) ?? body;
  return {
    id: candidateIdFor(postUrl),
    kind: "x",
    title: truncate(firstLine.replace(/https?:\/\/\S+/g, "").trim() || "X投稿", 70),
    source: data.author_name ? `${data.author_name}(@${authorHandle})` : `@${authorHandle}`,
    publishedAt: dateMatch ? safeDate(dateMatch[1]) : null,
    summary: truncate(body, 200),
    url: postUrl,
    xPost: {
      id,
      url: postUrl,
      authorName: data.author_name ?? authorHandle,
      authorHandle,
      text: body,
      createdAt: dateMatch ? safeDate(dateMatch[1]) : null,
    },
    linkedArticleUrl: linkInPost ? normalizeUrl(linkInPost) : undefined,
    provider: "x_oembed",
    contentLevel: "post",
    isDemo: false,
    matchedQueries: [],
  };
}

function safeDate(s: string): string | null {
  const ja = s.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
  if (ja) return new Date(Date.UTC(Number(ja[1]), Number(ja[2]) - 1, Number(ja[3]))).toISOString();
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function meta(html: string, keys: string[]): string {
  for (const key of keys) {
    const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*content=["']([^"']*)["']`, "i");
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${key}["']`, "i");
    const m = html.match(re1) ?? html.match(re2);
    if (m && m[1].trim()) return decodeEntities(m[1]).trim();
  }
  return "";
}

export async function fetchPageMeta(url: string) {
  const { text: html, finalUrl, contentType } = await fetchText(url, { headers: { Accept: "text/html" } });
  if (contentType && !contentType.includes("html")) throw new SourceError("HTMLページではありません");
  const head = html.slice(0, 200_000);
  const title = meta(head, ["og:title", "twitter:title"]) || stripTags(head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  const description = meta(head, ["og:description", "description", "twitter:description"]);
  // 「…配信シェアNo.1｜PR TIMES」のような長い名称は最後の区切りだけ使う
  const siteName = meta(head, ["og:site_name", "application-name"]).split(/[｜|]/).pop()?.trim() ?? "";
  const published = meta(head, ["article:published_time", "pubdate", "date", "og:updated_time"]);
  return { title, description, siteName, published: published ? safeDate(published) : null, finalUrl };
}

async function importArticle(url: string): Promise<Candidate> {
  const m = await fetchPageMeta(url);
  if (!m.title) throw new SourceError("ページの見出しを取得できませんでした");
  const finalUrl = /news\.google\.com/.test(m.finalUrl) ? url : m.finalUrl;
  const host = new URL(finalUrl).hostname.replace(/^www\./, "");
  const summary = truncate(m.description, 180);
  return {
    id: candidateIdFor(finalUrl),
    kind: "article",
    title: m.title,
    source: m.siteName || host,
    publishedAt: m.published,
    summary,
    url: finalUrl,
    provider: "url",
    contentLevel: summary ? "summary" : "headline",
    isDemo: false,
    matchedQueries: [],
  };
}
