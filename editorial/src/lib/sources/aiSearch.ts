// Claude の Web検索でニュース・調査記事を探す。
// Google ニュースのRSSはクラウドのサーバーからの取得を拒否する(HTTP 503)ため、その代わりに使う。
// 費用がかかるため、同じ検索は30分間使い回す。
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { anthropicKey, searchModel } from "../config";
import type { Candidate } from "../types";
import { parseAiSearch } from "./aiSearchParse";
import { SourceError } from "./http";

const CACHE_TTL_MS = 30 * 60 * 1000;
const cache = new Map<string, { at: number; items: Candidate[] }>();

const SYSTEM = `あなたはニュースリサーチャーです。Web検索で、指定されたテーマに関する日本語のニュース記事・調査記事を集めます。
- 対象: 新聞・通信社・専門メディアの報道、企業や団体の公式発表・調査結果、公的機関の発表。
- 除外: 求人票・求人検索ページ、広告、個人ブログ、まとめサイト、SNS投稿、同じ記事の転載。
- 新しいものを優先し、なるべく直近1か月以内。
- summary は検索結果に書かれている内容だけを使い、1〜2文・80字以内の日本語で。推測や意見を書かない。
- 見つからない項目は空文字にする。URLは実在する記事のURLだけを書く。`;

function prompt(query: string, related: string[]): string {
  const terms = [query, ...related];
  return [
    `テーマ: ${query}`,
    related.length ? `関連ワード: ${related.join(" / ")}` : "",
    "",
    `テーマと関連ワードで検索し、関連する記事を最大20件集めてください(1つの語に偏らないように)。`,
    "次の形式のJSON配列だけを ```json のコードブロックで出力してください(前置き不要)。",
    '[{"title": "見出し", "source": "媒体名", "date": "YYYY-MM-DD", "url": "https://...", "summary": "要点", "query": "その記事が該当した語"}]',
    `query は次のいずれか: ${terms.join(" / ")}`,
  ]
    .filter((l) => l !== "")
    .join("\n");
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!client) client = new Anthropic({ apiKey: anthropicKey() ?? undefined, maxRetries: 2, timeout: 180_000 });
  return client;
}

/** 有料のため、EDITORIAL_AI_SEARCH=on のときだけ使う(既定は使わない) */
export function isAiSearchAvailable(): boolean {
  return anthropicKey() !== null && process.env.EDITORIAL_AI_SEARCH?.trim() === "on";
}

export async function searchWithAi(query: string, related: string[]): Promise<Candidate[]> {
  if (!anthropicKey()) throw new SourceError("Claude 未接続");
  const key = `${query}\u0000${related.join(",")}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.items;

  const messages: Anthropic.MessageParam[] = [{ role: "user", content: prompt(query, related) }];
  const tools: Anthropic.ToolUnion[] = [
    {
      type: "web_search_20260209",
      name: "web_search",
      max_uses: Math.min(5, 2 + related.length),
      user_location: { type: "approximate", country: "JP", timezone: "Asia/Tokyo" },
    },
  ];
  try {
    for (let turn = 0; turn < 4; turn++) {
      const res = await getClient().messages.create({
        model: searchModel(),
        max_tokens: 16000,
        system: SYSTEM,
        messages,
        tools,
        output_config: { effort: "low" },
      });
      if (res.stop_reason === "pause_turn") {
        messages.push({ role: "assistant", content: res.content });
        continue;
      }
      if (res.stop_reason === "refusal") throw new SourceError("この検索語では検索できませんでした");
      const text = res.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("\n");
      const items = parseAiSearch(text, query, related);
      cache.set(key, { at: Date.now(), items });
      if (cache.size > 200) cache.delete(cache.keys().next().value as string);
      return items;
    }
    throw new SourceError("検索が時間内に終わりませんでした");
  } catch (e) {
    if (e instanceof SourceError) throw e;
    console.warn("[sources] ai search failed", e instanceof Error ? e.message : e);
    if (e instanceof Anthropic.AuthenticationError) throw new SourceError("Claude のAPIキーが無効です");
    if (e instanceof Anthropic.RateLimitError) throw new SourceError("Claude の利用上限に達しました");
    throw new SourceError("AI Web検索に失敗しました");
  }
}
