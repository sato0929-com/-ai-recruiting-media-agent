"use client";

import { useEffect } from "react";
import { useAppState } from "@/lib/client/AppState";
import { Icon } from "./Icon";

export function ConnectionPanel({ onClose }: { onClose: () => void }) {
  const { status } = useAppState();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <section className="sheet" role="dialog" aria-modal="true" aria-label="接続状況" onClick={(e) => e.stopPropagation()}>
        <header className="sheet__head">
          <h2>接続状況</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="閉じる">
            <Icon name="close" />
          </button>
        </header>
        {!status ? (
          <p className="muted">確認中…</p>
        ) : (
          <dl className="conn">
            <div className="conn__row">
              <dt>記事検索</dt>
              <dd>
                <Badge live={status.articles.mode === "live"} liveText="公開フィード" />
                <p>
                  {status.generation.mode === "live"
                    ? "サーバーから Google ニュースを取得できないときは、Claude の Web検索で代わりに記事を探します(1回10〜40円程度の見込み。同じ検索は30分間使い回します)。"
                    : "Claude のAPIキーを設定すると、Google ニュースを取得できないときに AI Web検索で代わりに記事を探せます。"}
                </p>
                <ul className="conn__feeds">
                  {status.articles.feeds.map((f) => (
                    <li key={f.id}>
                      <strong>{f.label}</strong>
                      <span>{f.note}</span>
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
            <div className="conn__row">
              <dt>X 投稿検索</dt>
              <dd>
                <Badge live={status.x.mode === "live"} liveText="接続済み" />
                <p>{status.x.note}</p>
              </dd>
            </div>
            <div className="conn__row">
              <dt>コメント生成</dt>
              <dd>
                <Badge live={status.generation.mode === "live"} liveText={`Claude(${status.generation.model})`} offText="未接続(デモ生成)" />
                <p>
                  {status.generation.mode === "live"
                    ? "選んだ情報と自分の一言をもとに、Claudeが3案を作ります。"
                    : "ANTHROPIC_API_KEY が未設定のため、テンプレートによるデモ案になります。"}
                </p>
              </dd>
            </div>
            <div className="conn__row">
              <dt>投稿</dt>
              <dd>
                <span className="badge badge--off">手動</span>
                <p>コピーしてXで投稿します。自動投稿・予約は未接続です。予定日は編集計画として扱います。</p>
              </dd>
            </div>
            <div className="conn__row">
              <dt>保存先</dt>
              <dd>
                <p className="mono">{status.storage.file}</p>
              </dd>
            </div>
          </dl>
        )}
        <p className="sheet__foot">APIキーはサーバー側でのみ管理し、ブラウザには送りません。</p>
        {status?.auth && (
          <button
            type="button"
            className="btn btn--ghost btn--sm sheet__logout"
            onClick={async () => {
              await fetch("/api/logout", { method: "POST" }).catch(() => undefined);
              window.location.href = "/login";
            }}
          >
            ログアウト
          </button>
        )}
      </section>
    </div>
  );
}

function Badge({ live, liveText, offText = "未接続" }: { live: boolean; liveText: string; offText?: string }) {
  return <span className={`badge ${live ? "badge--live" : "badge--off"}`}>{live ? liveText : offText}</span>;
}
