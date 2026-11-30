"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CandidateItem } from "@/components/CandidateItem";
import { useAppState } from "@/lib/client/AppState";
import { rememberCandidates, type Filter } from "@/lib/client/session";
import type { Candidate } from "@/lib/types";

export default function SavedPage() {
  const router = useRouter();
  const { state, loadError } = useAppState();
  const [filter, setFilter] = useState<Filter>("all");
  const saved = state?.saved ?? [];
  const visible = filter === "all" ? saved : saved.filter((c) => c.kind === filter);
  const usedIds = new Set(state?.drafts.map((d) => d.candidate.id));

  const onCompose = (c: Candidate) => {
    rememberCandidates([c]);
    router.push(`/write?c=${encodeURIComponent(c.id)}`);
  };

  return (
    <div className="page">
      <header className="page-head">
        <h1>保存した候補</h1>
        <p className="muted">あとで書くために残した記事・調査とX投稿です。</p>
      </header>
      {loadError && <p className="notice notice--error">{loadError}</p>}
      {!state && !loadError && <p className="muted">読み込み中…</p>}
      {state && saved.length === 0 && (
        <div className="state state--empty">
          <p className="state__title">まだ保存した候補はありません</p>
          <p className="muted">
            <Link href="/" className="textlink">
              探す
            </Link>
            で気になる情報の「保存」を押すと、ここに並びます。
          </p>
        </div>
      )}
      {saved.length > 0 && (
        <>
          <div className="tabs" role="tablist" aria-label="絞り込み">
            {(
              [
                ["all", "すべて"],
                ["article", "記事・調査"],
                ["x", "X投稿"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={filter === key}
                className={`tabs__item ${filter === key ? "is-active" : ""}`}
                onClick={() => setFilter(key)}
              >
                {label}
                <span className="tabs__count">{key === "all" ? saved.length : saved.filter((c) => c.kind === key).length}</span>
              </button>
            ))}
          </div>
          <ul className="cand-list">
            {visible.map((c) => (
              <CandidateItem key={c.id} candidate={c} onCompose={onCompose} flag={usedIds.has(c.id) ? "下書きあり" : undefined} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
