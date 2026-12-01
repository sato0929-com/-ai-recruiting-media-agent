import { NextResponse } from "next/server";
import { anthropicKey } from "@/lib/config";
import { generateWithClaude, GenerationError } from "@/lib/generate/claude";
import { generateDemo } from "@/lib/generate/demo";
import { researchArticle } from "@/lib/generate/research";
import { contentNotice, effectiveContentLevel, type GenerateRequest, type GenerateResponse } from "@/lib/generate/shared";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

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
      notice: "見本(テンプレート)です。AI(Claude)が未接続のため、記事の内容は読んでいません。記事に沿った案にするには Claude のAPIキーを設定してください。",
    };
    return NextResponse.json(res);
  }

  try {
    // 記事は、まず元記事の本文を読んで事実を抜き出す(一度読んだ結果は下書きに保存して使い回す)
    const research =
      body.candidate.kind === "article" && !body.candidate.isDemo
        ? body.research?.at
          ? body.research
          : await researchArticle(body.candidate)
        : null;
    const { variants, model } = await generateWithClaude(body.candidate, userNote, articleNotes, format, research);
    const notice = research?.found
      ? `元記事の本文から読み取った事実(${research.facts.length}点)をもとに作成しました。${articleNotes.trim() ? "記事メモも使っています。" : ""}`
      : research
        ? `元記事の本文を見つけられませんでした。${base.notice}`
        : base.notice;
    const res: GenerateResponse = { ...base, mode: "claude", model, variants, notice, research };
    return NextResponse.json(res);
  } catch (e) {
    const err = e instanceof GenerationError ? e : new GenerationError("生成に失敗しました", true);
    return NextResponse.json({ error: err.message, retryable: err.retryable }, { status: 502 });
  }
}
