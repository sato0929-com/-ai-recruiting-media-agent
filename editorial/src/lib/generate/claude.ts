// Claude によるコメント案生成。APIキーはサーバー側の環境変数でのみ扱う。
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { anthropicKey, claudeModel } from "../config";
import type { Angle, ArticleResearch, Candidate, PostFormat, Variant } from "../types";
import { angleLabel } from "./shared";
import { buildUserMessage, SYSTEM_PROMPT } from "./prompt";

const OutputSchema = z.object({
  variants: z
    .array(
      z.object({
        angle: z.enum(["A", "B", "C"]),
        body: z.string(),
      }),
    )
    .describe("A・B・Cの3案。bodyは投稿本文のみ(URLを含めない)"),
});

export class GenerationError extends Error {
  constructor(
    message: string,
    public readonly retryable: boolean,
  ) {
    super(message);
  }
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!client) client = new Anthropic({ apiKey: anthropicKey() ?? undefined, maxRetries: 2, timeout: 120_000 });
  return client;
}

export async function generateWithClaude(
  candidate: Candidate,
  userNote: string,
  articleNotes: string,
  format: PostFormat,
  research?: ArticleResearch | null,
): Promise<{ variants: Variant[]; model: string }> {
  const model = claudeModel();
  const hasNote = userNote.trim().length > 0;
  let response;
  try {
    response = await getClient().beta.messages.parse({
      model,
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildUserMessage(candidate, userNote, articleNotes, format, research) }],
      output_config: { effort: "medium", format: betaZodOutputFormat(OutputSchema) },
      // 安全分類器による拒否時は、サーバー側で別モデルに自動で切り替える
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new GenerationError("APIキーが無効です(ANTHROPIC_API_KEY)", false);
    if (e instanceof Anthropic.PermissionDeniedError) throw new GenerationError("このAPIキーではモデルを利用できません", false);
    if (e instanceof Anthropic.NotFoundError) throw new GenerationError(`モデル ${model} が見つかりません`, false);
    if (e instanceof Anthropic.RateLimitError) throw new GenerationError("利用上限に達しました。少し待って再試行してください", true);
    if (e instanceof Anthropic.APIConnectionError) throw new GenerationError("Claude APIに接続できませんでした", true);
    if (e instanceof Anthropic.APIError) throw new GenerationError(`生成に失敗しました(${e.status ?? "不明"})`, true);
    throw new GenerationError("生成に失敗しました", true);
  }

  if (response.stop_reason === "refusal") throw new GenerationError("この内容ではコメント案を生成できませんでした", false);
  if (response.stop_reason === "max_tokens") throw new GenerationError("生成が途中で止まりました。再試行してください", true);
  const parsed = response.parsed_output;
  if (!parsed) throw new GenerationError("生成結果を読み取れませんでした。再試行してください", true);

  const byAngle = new Map<Angle, string>();
  for (const v of parsed.variants) if (!byAngle.has(v.angle) && v.body.trim()) byAngle.set(v.angle, v.body.trim());
  const angles: Angle[] = ["A", "B", "C"];
  if (angles.some((a) => !byAngle.has(a))) throw new GenerationError("3案がそろいませんでした。再試行してください", true);

  const stamp = Date.now().toString(36);
  return {
    model: response.model,
    variants: angles.map((a) => ({ id: `v_${stamp}_${a}`, angle: a, label: angleLabel(a, hasNote), body: byAngle.get(a)! })),
  };
}
