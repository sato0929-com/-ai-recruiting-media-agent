// 生成の入出力と、切り口の定義。サーバー/クライアント共通。
import type { Angle, Candidate, ContentLevel, PostFormat, Variant } from "../types";

export interface GenerateRequest {
  candidate: Candidate;
  userNote: string;
  articleNotes: string;
  format: PostFormat;
  /** true のときはキーが無くてもテンプレートのデモ生成を許可する */
  allowDemo: boolean;
}

export interface GenerateResponse {
  mode: "claude" | "demo";
  model?: string;
  variants: Variant[];
  contentLevel: ContentLevel;
  /** 生成に使った情報の範囲や注意点 */
  notice: string;
  generatedAt: string;
}

export const ANGLE_LABELS: Record<Angle, string> = {
  A: "このニュースのどこに注目したか",
  B: "経営者なら具体的に何をするか",
  C: "自分の経験や判断とどうつながるか",
};

export const ANGLE_C_QUESTION = "現場で確認したい問い";

export function angleLabel(angle: Angle, hasNote: boolean): string {
  if (angle === "C" && !hasNote) return ANGLE_C_QUESTION;
  return ANGLE_LABELS[angle];
}

/** 生成に使える情報の範囲を、本人のメモも含めて判定 */
export function effectiveContentLevel(c: Candidate, articleNotes: string): ContentLevel {
  if (articleNotes.trim()) return "summary";
  return c.contentLevel;
}

export function contentNotice(level: ContentLevel, candidate: Candidate, articleNotes: string): string {
  if (articleNotes.trim()) return "見出し・概要と、あなたが貼り付けた記事メモの範囲で生成しました。";
  if (level === "headline") return "取得できたのは見出しと媒体名だけです。見出しの範囲で生成したため、記事本文の内容は元記事で確認してください。";
  if (level === "post") return "X投稿の本文の範囲で生成しました。";
  return candidate.kind === "article"
    ? "取得できたのは見出しと概要だけです。その範囲で生成しました。"
    : "取得できた範囲で生成しました。";
}
