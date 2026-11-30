"use client";

import { useState } from "react";
import { useAppState } from "@/lib/client/AppState";
import { displayDate } from "@/lib/text/dates";
import { truncate } from "@/lib/text/normalize";
import type { Candidate } from "@/lib/types";
import { Icon } from "./Icon";

export function CandidateItem({
  candidate: c,
  onCompose,
  flag,
}: {
  candidate: Candidate;
  onCompose: (c: Candidate) => void;
  flag?: string;
}) {
  const { isSaved, saveCandidate, unsaveCandidate, toast } = useAppState();
  const saved = isSaved(c.id);
  const [busy, setBusy] = useState(false);

  const toggleSave = async () => {
    setBusy(true);
    const ok = saved ? await unsaveCandidate(c.id) : await saveCandidate(c);
    setBusy(false);
    if (ok) toast(saved ? "保存を解除しました" : "保存しました", "success");
  };

  return (
    <li className="cand">
      <div className="cand__meta">
        <span className={`kind kind--${c.kind}`}>{c.kind === "article" ? "記事・調査" : "X投稿"}</span>
        <span className="cand__source">{c.source}</span>
        <span aria-hidden="true">·</span>
        <time>{displayDate(c.publishedAt)}</time>
        {c.isDemo && <span className="demo-badge">デモ</span>}
        {flag && <span className="flag">{flag}</span>}
      </div>
      <h3 className="cand__title">{c.title}</h3>
      {c.summary && c.kind === "article" ? (
        <p className="cand__summary">{c.summary}</p>
      ) : c.kind === "x" ? (
        <p className="cand__summary cand__summary--post">{truncate(c.xPost?.text || c.summary, 160)}</p>
      ) : (
        <p className="cand__summary cand__summary--none">要点は取得できませんでした(見出しのみ)。元記事で確認してください。</p>
      )}
      {c.kind === "article" && c.xPost && (
        <p className="cand__linked">
          <span className="cand__linked-label">この記事を紹介したX投稿</span>
          {c.xPost.authorName}:{truncate(c.xPost.text, 60)}
        </p>
      )}
      {c.matchedQueries.length > 1 && <p className="cand__queries">該当した検索語:{c.matchedQueries.join(" / ")}</p>}
      <div className="cand__actions">
        <div className="cand__links">
          <a href={c.url} target="_blank" rel="noopener noreferrer" className="textlink">
            {c.kind === "article" ? "元記事" : "元投稿"}
            <Icon name="external" size={14} />
          </a>
          {c.kind === "article" && c.xPost && (
            <a href={c.xPost.url} target="_blank" rel="noopener noreferrer" className="textlink">
              X投稿
              <Icon name="external" size={14} />
            </a>
          )}
        </div>
        <div className="cand__buttons">
          <button
            type="button"
            className={`btn btn--ghost btn--sm ${saved ? "is-on" : ""}`}
            onClick={toggleSave}
            disabled={busy}
            aria-pressed={saved}
          >
            <Icon name={saved ? "bookmarkFill" : "bookmark"} size={16} />
            {saved ? "保存済み" : "保存"}
          </button>
          <button type="button" className="btn btn--primary btn--sm" onClick={() => onCompose(c)}>
            投稿案を作る
          </button>
        </div>
      </div>
    </li>
  );
}
