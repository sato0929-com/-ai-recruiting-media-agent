"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Icon } from "./Icon";

const PREFIX = "https://www.google.com/alerts/feeds/";

/** 保存テーマに Googleアラート のRSSを登録する(無料で新着記事を取り込む) */
export function AlertFeeds({
  feeds,
  theme,
  onChange,
  defaultOpen = false,
}: {
  feeds: string[];
  theme: string;
  onChange: (next: string[]) => void;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (defaultOpen) boxRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [defaultOpen]);
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const u = url.trim();
    if (!/^https:\/\/www\.google\.com\/alerts\/feeds\/[0-9]+\/[0-9]+$/.test(u)) {
      setError(`Googleアラートの「RSSフィード」のURL(${PREFIX}… で始まるもの)を貼り付けてください`);
      return;
    }
    setError(null);
    setUrl("");
    setOpen(false);
    if (!feeds.includes(u)) onChange([...feeds, u].slice(0, 5));
  };

  return (
    <div className="alerts" ref={boxRef}>
      <div className="alerts__head">
        <span className="related__label">Googleアラート</span>
        <span className="alerts__state">{feeds.length ? `${feeds.length}件 登録済み` : "未登録"}</span>
        <button type="button" className="textbutton" onClick={() => setOpen((v) => !v)}>
          {open ? "閉じる" : feeds.length ? "管理" : "登録する(無料)"}
        </button>
      </div>
      {open && (
        <div className="alerts__body">
          <ol className="alerts__howto">
            <li>
              <a href={`https://www.google.com/alerts#1:0`} target="_blank" rel="noopener noreferrer" className="textlink">
                Googleアラート
              </a>
              を開き、「{theme}」を入力
            </li>
            <li>「オプションを表示」→ 配信先を「RSSフィード」、言語「日本語」、地域「日本」にして「アラートを作成」</li>
            <li>一覧のRSSアイコンを長押し(PCは右クリック)→ リンクをコピーして、下に貼り付け</li>
          </ol>
          <form onSubmit={submit} className="urlimport__form">
            <input
              className="input"
              type="url"
              inputMode="url"
              placeholder={`${PREFIX}...`}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              aria-label="GoogleアラートのRSSフィードURL"
            />
            <button type="submit" className="btn btn--ghost btn--sm">
              登録
            </button>
          </form>
          {error && <p className="field-error">{error}</p>}
          {feeds.length > 0 && (
            <ul className="alerts__list">
              {feeds.map((f) => (
                <li key={f}>
                  <span className="mono">…{f.slice(-18)}</span>
                  <button type="button" className="textbutton textbutton--danger" onClick={() => onChange(feeds.filter((x) => x !== f))}>
                    <Icon name="trash" size={14} />
                    外す
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
