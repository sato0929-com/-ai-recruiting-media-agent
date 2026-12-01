"use client";

import { useState, type FormEvent } from "react";
import { MAX_RELATED } from "@/lib/sources/related";
import { Icon } from "./Icon";

/** 一緒に検索した関連ワード。×で外す、+で追加すると検索し直す。保存テーマなら記憶する。 */
export function RelatedWords({ words, isTheme, onChange }: { words: string[]; isTheme: boolean; onChange: (next: string[]) => void }) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const w = draft.trim();
    setDraft("");
    setAdding(false);
    if (w && !words.includes(w)) onChange([...words, w].slice(0, MAX_RELATED));
  };

  return (
    <div className="related">
      <span className="related__label">関連ワードも検索</span>
      <ul className="chips chips--small">
        {words.map((w) => (
          <li key={w}>
            <span className="chip chip--small chip--editing">
              {w}
              <button type="button" aria-label={`${w}を外す`} onClick={() => onChange(words.filter((x) => x !== w))}>
                <Icon name="close" size={12} />
              </button>
            </span>
          </li>
        ))}
        {words.length < MAX_RELATED && (
          <li>
            {adding ? (
              <form onSubmit={submit} className="chip-form">
                <input
                  autoFocus
                  className="chip-form__input chip-form__input--small"
                  value={draft}
                  maxLength={40}
                  placeholder="関連ワード"
                  onChange={(e) => setDraft(e.target.value)}
                  onBlur={() => !draft && setAdding(false)}
                  aria-label="追加する関連ワード"
                />
                <button type="submit" className="chip chip--small chip--add">
                  追加
                </button>
              </form>
            ) : (
              <button type="button" className="chip chip--small chip--add" onClick={() => setAdding(true)}>
                <Icon name="plus" size={12} />
                追加
              </button>
            )}
          </li>
        )}
      </ul>
      {isTheme && <span className="related__hint">このテーマの関連ワードとして保存されます</span>}
    </div>
  );
}
