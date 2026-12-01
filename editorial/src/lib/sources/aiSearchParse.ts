// AI Web検索の回答(JSON)を候補に変換する。サーバー/テスト共通(server-only を含めない)。
import type { Candidate } from "../types";
import { candidateIdFor, truncate } from "../text/normalize";

interface RawArticle {
  title?: unknown;
  source?: unknown;
  date?: unknown;
  url?: unknown;
  summary?: unknown;
  query?: unknown;
}

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function toIsoDate(s: string): string | null {
  if (!s) return null;
  const m = s.match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (m) return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).toISOString();
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** 回答の中の JSON 配列(```json ... ``` でも素の [...] でも)を取り出して候補にする */
export function parseAiSearch(text: string, query: string, related: string[]): Candidate[] {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text.slice(text.indexOf("["), text.lastIndexOf("]") + 1);
  let arr: RawArticle[];
  try {
    const parsed = JSON.parse(body) as unknown;
    arr = Array.isArray(parsed) ? (parsed as RawArticle[]) : [];
  } catch {
    return [];
  }
  const terms = new Set([query, ...related]);
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const a of arr) {
    const url = str(a.url);
    const title = str(a.title);
    if (!/^https?:\/\//.test(url) || !title || seen.has(url)) continue;
    seen.add(url);
    const q = str(a.query);
    const summary = truncate(str(a.summary), 180);
    out.push({
      id: candidateIdFor(url),
      kind: "article",
      title,
      source: str(a.source) || new URL(url).hostname.replace(/^www\./, ""),
      publishedAt: toIsoDate(str(a.date)),
      summary,
      url,
      provider: "ai_search",
      contentLevel: summary ? "summary" : "headline",
      isDemo: false,
      matchedQueries: [terms.has(q) ? q : query],
    });
  }
  return out;
}
