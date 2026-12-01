"use client";

// 投稿まわりの手動操作。コピーや画面移動では状態を「投稿済み」にしない(本人が明示的に変更する)。
import type { Draft } from "../types";
import { composeLinkPost } from "../text/xLength";

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 下のフォールバックへ */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-1000px";
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function quoteTargetUrl(d: Pick<Draft, "candidate">): string | null {
  return d.candidate.xPost?.url ?? null;
}

/** 下書きの完成形テキスト */
export function finalText(d: Pick<Draft, "format" | "body" | "linkUrl">): string {
  return d.format === "link" ? composeLinkPost(d.body, d.linkUrl) : d.body.trimEnd();
}

/**
 * 主操作を実行する。
 * - 記事リンク投稿: 本文+記事URLをコピー
 * - X引用投稿: コメントをコピーして元投稿を開く(Xアプリ/ブラウザで「引用」を選んで貼り付ける)
 * iOS Safari ではユーザー操作の直後でないとコピーも新規タブも拒否されるため、
 * コピーを開始してから(待たずに)同じ操作の中で元投稿を開く。
 */
export async function runPrimaryAction(d: Pick<Draft, "format" | "body" | "linkUrl" | "candidate">): Promise<{ copied: boolean; opened: boolean }> {
  if (d.format === "quote") {
    const url = quoteTargetUrl(d);
    const copying = copyText(finalText(d));
    if (url) window.open(url, "_blank", "noopener,noreferrer");
    return { copied: await copying, opened: !!url };
  }
  return { copied: await copyText(finalText(d)), opened: false };
}

/**
 * X公式の Web Intent(https://docs.x.com/x-for-websites/web-intents/overview)で、
 * 本文とURLを入れた状態のXの投稿画面を開く。APIキー・アプリ登録・料金は不要。
 * iPhoneでXアプリが入っていればアプリの投稿画面が開き、投稿ボタンは本人が押す。
 * - 記事リンク投稿: url に記事URL
 * - X引用投稿: url に元投稿のURL(投稿内で元投稿が引用表示される)
 */
export function xIntentUrl(d: Pick<Draft, "format" | "body" | "linkUrl" | "candidate">): string | null {
  const target = d.format === "link" ? d.linkUrl.trim() : (quoteTargetUrl(d) ?? "");
  if (!d.body.trim()) return null;
  const params = new URLSearchParams({ text: d.body.trimEnd() });
  if (target) params.set("url", target);
  return `https://x.com/intent/tweet?${params.toString()}`;
}

/** Xの投稿画面を開く。開くだけで「投稿済み」にはしない。 */
export function openXComposer(d: Pick<Draft, "format" | "body" | "linkUrl" | "candidate">): boolean {
  const url = xIntentUrl(d);
  if (!url) return false;
  window.open(url, "_blank", "noopener,noreferrer");
  return true;
}

export function primaryActionLabel(format: Draft["format"]): string {
  return format === "link" ? "本文＋記事URLをコピー" : "コメントをコピーして元投稿を開く";
}
