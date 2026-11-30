import { NextResponse } from "next/server";
import { anthropicKey } from "@/lib/config";
import { generateWithClaude, GenerationError } from "@/lib/generate/claude";
import { generateDemo } from "@/lib/generate/demo";
import { contentNotice, effectiveContentLevel, type GenerateRequest, type GenerateResponse } from "@/lib/generate/shared";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as GenerateRequest | null;
  if (!body?.candidate?.title) return NextResponse.json({ error: "元情報がありません" }, { status: 400 });
  const userNote = (body.userNote || "").slice(0, 400);
  const articleNotes = (body.articleNotes || "").slice(0, 2000);
  const format = body.format === "quote" ? "quote" : "link";
  const level = effectiveContentLevel(body.candidate, articleNotes);
  const base = { contentLevel: level, notice: contentNotice(level, body.candidate, articleNotes), generatedAt: new Date().toISOString() };

  if (!anthropicKey()) {
    if (!body.allowDemo) {
      return NextResponse.json({ error: "Claude APIが未接続です(ANTHROPIC_API_KEY)。", code: "unconfigured" }, { status: 503 });
    }
    const res: GenerateResponse = {
      ...base,
      mode: "demo",
      variants: generateDemo(body.candidate, userNote),
      notice: `デモ生成(テンプレート)です。Claudeは使っていません。${base.notice}`,
    };
    return NextResponse.json(res);
  }

  try {
    const { variants, model } = await generateWithClaude(body.candidate, userNote, articleNotes, format);
    const res: GenerateResponse = { ...base, mode: "claude", model, variants };
    return NextResponse.json(res);
  } catch (e) {
    const err = e instanceof GenerationError ? e : new GenerationError("生成に失敗しました", true);
    return NextResponse.json({ error: err.message, retryable: err.retryable }, { status: 502 });
  }
}
