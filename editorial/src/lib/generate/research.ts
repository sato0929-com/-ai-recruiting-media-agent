// コメント案を作る前に、元記事の本文を Claude に読ませて「記事に書かれている事実」だけを抜き出す。
// Google ニュースのRSSは見出ししか持たないため、Web検索(見出し+媒体名)とWeb取得で元記事を探して読む。
// 見つからなければ found=false を返し、生成側は見出し・概要の範囲にとどめる。
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { anthropicKey, claudeModel } from "../config";
import { displayDate } from "../text/dates";
import type { ArticleResearch, Candidate } from "../types";
import { parseResearch } from "./shared";

const SYSTEM = `あなたは編集部のリサーチ担当です。指定された1本の記事の原文を探して読み、その記事本文に書かれている事実だけを抜き出します。
- 推測、一般論、背景知識、他の記事の情報を混ぜない。数字・主体(誰が)・時期は原文どおりに書く。
- 原文を長く写さず、1項目60字以内で言い換える。
- 同じ記事が見つからない、または本文を読めなかった場合は、無理に埋めずに FOUND: no と書く。`;

function userPrompt(c: Candidate): string {
  return [
    "次の記事の原文を探して読んでください。",
    `見出し: ${c.title}`,
    `媒体: ${c.source}`,
    `日付: ${displayDate(c.publishedAt)}`,
    `URL: ${c.url}`,
    c.summary ? `概要(取得元のもの): ${c.summary}` : "",
    "",
    "手順: URLを開いて読む。URLが news.google.com のものや開けない場合は、見出しと媒体名でWeb検索して同じ記事を探して開く。",
    "",
    "次の形式だけで答えてください(前置きは不要):",
    "FOUND: yes または no",
    "URL: 読んだ元記事のURL",
    "TITLE: 読んだ記事の見出し",
    "FACTS:",
    "- 記事に書かれた事実(3〜8個)",
  ]
    .filter((l) => l !== undefined)
    .join("\n");
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!client) client = new Anthropic({ apiKey: anthropicKey() ?? undefined, maxRetries: 2, timeout: 180_000 });
  return client;
}

export async function researchArticle(c: Candidate): Promise<ArticleResearch> {
  const at = new Date().toISOString();
  if (c.kind !== "article" || c.isDemo) return { found: false, facts: [], sourceUrl: null, sourceTitle: null, at };

  const messages: Anthropic.MessageParam[] = [{ role: "user", content: userPrompt(c) }];
  const tools: Anthropic.ToolUnion[] = [
    {
      type: "web_search_20260209",
      name: "web_search",
      max_uses: 3,
      user_location: { type: "approximate", country: "JP", timezone: "Asia/Tokyo" },
    },
    { type: "web_fetch_20260209", name: "web_fetch", max_uses: 3 },
  ];

  try {
    // サーバー側ツールは長くなると一時停止(pause_turn)するので、続きを数回まで促す
    for (let turn = 0; turn < 4; turn++) {
      const res = await getClient().messages.create({
        model: claudeModel(),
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
      if (res.stop_reason === "refusal") break;
      const texts = res.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text);
      return { ...parseResearch(texts.join("\n")), at };
    }
  } catch (e) {
    console.warn("[research] failed", e instanceof Error ? e.message : e);
  }
  return { found: false, facts: [], sourceUrl: null, sourceTitle: null, at };
}
