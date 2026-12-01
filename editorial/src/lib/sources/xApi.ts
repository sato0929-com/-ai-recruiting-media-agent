// X API v2 Recent Search(直近7日)。従量課金: 投稿の読み取り1件ごとに課金されるため、件数は少なめに抑える。
// https://docs.x.com/x-api/posts/search/introduction
import "server-only";
import { xBearerToken, xMaxResults, FETCH_TIMEOUT_MS } from "../config";
import type { Candidate } from "../types";
import { candidateIdFor, normalizeUrl, truncate } from "../text/normalize";
import { SourceError } from "./http";

interface XUrlEntity {
  expanded_url?: string;
  unwound_url?: string;
  title?: string;
  description?: string;
}
interface XTweet {
  id: string;
  text: string;
  author_id: string;
  created_at?: string;
  entities?: { urls?: XUrlEntity[] };
}
interface XUser {
  id: string;
  name: string;
  username: string;
}

export function isXConfigured(): boolean {
  return xBearerToken() !== null;
}

function quoteTerm(t: string): string {
  const s = t.trim().replace(/"/g, "");
  return /\s/.test(s) ? `"${s}"` : s;
}

/** 検索語と関連ワードを OR でつなぎ、1回のリクエストで検索する(課金は取得件数ごとのため、回数を増やさない) */
export function buildXQuery(q: string, related: string[] = []): string {
  const suffix = " lang:ja -is:retweet -is:reply";
  const terms = [q, ...related].map(quoteTerm).filter(Boolean);
  let body = terms.length > 1 ? `(${terms.join(" OR ")})` : terms[0] ?? "";
  // クエリ長の上限(512文字)に収まるよう、関連ワードを後ろから減らす
  while (body.length + suffix.length > 500 && terms.length > 1) {
    terms.pop();
    body = terms.length > 1 ? `(${terms.join(" OR ")})` : terms[0];
  }
  return body + suffix;
}

export async function searchX(query: string, related: string[] = []): Promise<Candidate[]> {
  const token = xBearerToken();
  if (!token) throw new SourceError("未接続");
  const params = new URLSearchParams({
    query: buildXQuery(query, related),
    max_results: String(xMaxResults()),
    "tweet.fields": "created_at,entities,author_id",
    expansions: "author_id",
    "user.fields": "name,username",
    sort_order: "relevancy",
  });
  let res: Response;
  try {
    res = await fetch(`https://api.x.com/2/tweets/search/recent?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new SourceError("X APIに接続できませんでした");
  }
  if (res.status === 401 || res.status === 403) throw new SourceError("認証エラー(トークンまたは契約権限を確認)", res.status);
  if (res.status === 402) throw new SourceError("クレジット不足", res.status);
  if (res.status === 429) throw new SourceError("利用上限に達しました。しばらく待って再検索してください", res.status);
  if (!res.ok) throw new SourceError(`X API HTTP ${res.status}`, res.status);

  const json = (await res.json()) as { data?: XTweet[]; includes?: { users?: XUser[] } };
  const users = new Map((json.includes?.users ?? []).map((u) => [u.id, u]));
  return (json.data ?? []).map((t): Candidate => {
    const user = users.get(t.author_id);
    const handle = user?.username ?? "unknown";
    const url = `https://x.com/${handle}/status/${t.id}`;
    const linked = (t.entities?.urls ?? [])
      .map((u) => u.unwound_url || u.expanded_url)
      .find((u) => u && !/^https?:\/\/(x|twitter)\.com\//.test(u));
    const firstLine = t.text.split("\n").find((l) => l.trim()) ?? t.text;
    return {
      id: candidateIdFor(url),
      kind: "x",
      title: truncate(firstLine.replace(/https?:\/\/\S+/g, "").trim() || t.text, 70),
      source: user ? `${user.name}(@${handle})` : `@${handle}`,
      publishedAt: t.created_at ?? null,
      summary: truncate(t.text.replace(/https?:\/\/t\.co\/\S+/g, "").trim(), 200),
      url,
      xPost: {
        id: t.id,
        url,
        authorName: user?.name ?? handle,
        authorHandle: handle,
        text: t.text,
        createdAt: t.created_at ?? null,
      },
      linkedArticleUrl: linked ? normalizeUrl(linked) : undefined,
      provider: "x_api",
      contentLevel: "post",
      isDemo: false,
      matchedQueries: [query],
    };
  });
}
