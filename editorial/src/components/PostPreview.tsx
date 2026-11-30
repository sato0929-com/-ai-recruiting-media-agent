"use client";

import { truncate } from "@/lib/text/normalize";
import { X_MAX_WEIGHT, xWeightedLength } from "@/lib/text/xLength";
import type { Candidate, PostFormat } from "@/lib/types";
import { finalText } from "@/lib/client/postActions";

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** 投稿の完成形プレビュー(Xの見た目を模しすぎず、構成と文字数が分かる程度) */
export function PostPreview({ body, format, linkUrl, candidate }: { body: string; format: PostFormat; linkUrl: string; candidate: Candidate }) {
  const text = finalText({ body, format, linkUrl });
  const len = xWeightedLength(text);
  const over = len > X_MAX_WEIGHT;
  return (
    <figure className="preview">
      <figcaption className="preview__cap">
        <span>完成形プレビュー({format === "link" ? "記事リンク投稿" : "X引用投稿"})</span>
        <span className={`counter ${over ? "is-over" : ""}`}>
          {len}/{X_MAX_WEIGHT}
        </span>
      </figcaption>
      <div className="preview__card">
        <div className="preview__who">
          <span className="preview__avatar" aria-hidden="true" />
          <span className="preview__name">あなたのアカウント</span>
        </div>
        <p className="preview__body">{body.trim() ? text.replace(/\n\n?$/, "") : <span className="muted">本文が入るとここに表示されます</span>}</p>
        {format === "link" && linkUrl && (
          <div className="preview__linkcard">
            <span className="preview__host">{hostOf(linkUrl)}</span>
            <span className="preview__title">{candidate.kind === "article" ? candidate.title : "リンク先の記事"}</span>
          </div>
        )}
        {format === "quote" && candidate.xPost && (
          <div className="preview__quote">
            <span className="preview__qauthor">{candidate.xPost.authorName}</span>
            <span>{truncate(candidate.xPost.text, 120)}</span>
          </div>
        )}
      </div>
      {format === "link" && <p className="preview__note">URLは文字数に関係なく23文字として数えます。</p>}
    </figure>
  );
}
