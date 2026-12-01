"use client";

import { useState, type FormEvent } from "react";
import { useAppState } from "@/lib/client/AppState";
import { rememberCandidates } from "@/lib/client/session";
import type { Candidate } from "@/lib/types";
import { Icon } from "./Icon";

/** 記事URLやX投稿URLを貼り付けて候補にする(X API未契約でも使える手動フロー) */
export function UrlImport({ onImported, onSaved }: { onImported: (c: Candidate) => void; onSaved: () => void }) {
  const { saveCandidate } = useAppState();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imported, setImported] = useState<Candidate | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await importUrl(url);
  };

  /** コピーしたリンクを読み取って、そのまま取り込む(iPhoneでは「ペースト」の確認が出る) */
  const fromClipboard = async () => {
    setOpen(true);
    setError(null);
    try {
      const text = (await navigator.clipboard.readText()).trim();
      const found = text.match(/https?:\/\/\S+/)?.[0];
      if (!found) {
        setError("コピーした内容にリンクがありませんでした。Xの投稿で「共有 → リンクをコピー」してから押してください。");
        return;
      }
      setUrl(found);
      await importUrl(found);
    } catch {
      setError("コピーした内容を読み取れませんでした。下の欄に貼り付けて「取り込む」を押してください。");
    }
  };

  const importUrl = async (raw: string) => {
    if (!raw.trim()) return;
    setBusy(true);
    setError(null);
    setImported(null);
    try {
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: raw.trim() }),
      });
      const data = (await res.json()) as { candidate?: Candidate; error?: string };
      if (!res.ok || !data.candidate) throw new Error(data.error || "取り込めませんでした");
      rememberCandidates([data.candidate]);
      setImported(data.candidate);
    } catch (err) {
      setError(err instanceof Error ? err.message : "取り込めませんでした");
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <div className="urlimport__buttons">
        <button type="button" className="textbutton" onClick={() => void fromClipboard()}>
          <Icon name="copy" size={14} />
          コピーしたリンクを追加
        </button>
        <button type="button" className="textbutton" onClick={() => setOpen(true)}>
          <Icon name="link" size={14} />
          URLから追加
        </button>
      </div>
    );
  }

  return (
    <div className="urlimport">
      <form onSubmit={submit} className="urlimport__form">
        <input
          className="input"
          type="url"
          inputMode="url"
          placeholder="記事URL または X投稿URL"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          aria-label="取り込むURL"
        />
        <button type="submit" className="btn btn--ghost btn--sm" disabled={busy}>
          {busy ? "取得中…" : "取り込む"}
        </button>
        <button type="button" className="icon-button" aria-label="閉じる" onClick={() => setOpen(false)}>
          <Icon name="close" size={16} />
        </button>
      </form>
      {error && <p className="field-error">{error}</p>}
      {imported && (
        <div className="urlimport__result">
          <p>
            <span className="kind">{imported.kind === "article" ? "記事" : "X投稿"}</span>
            {imported.title}
          </p>
          <div className="urlimport__actions">
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={async () => {
                if (await saveCandidate(imported)) onSaved();
              }}
            >
              保存
            </button>
            <button type="button" className="btn btn--primary btn--sm" onClick={() => onImported(imported)}>
              投稿案を作る
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
