"use client";

import { useState, type FormEvent } from "react";
import { useAppState } from "@/lib/client/AppState";
import { Icon } from "./Icon";

export function ThemeChips({ current, onPick, pendingQuery }: { current: string; onPick: (q: string) => void; pendingQuery: string }) {
  const { state, setThemes } = useAppState();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const themes = state?.themes ?? [];

  const add = async (label: string) => {
    const l = label.trim();
    if (!l || themes.some((t) => t.label === l)) {
      setAdding(false);
      setDraft("");
      return;
    }
    await setThemes([...themes, { id: `t_${Date.now().toString(36)}`, label: l }]);
    setDraft("");
    setAdding(false);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void add(draft);
  };

  const canSaveCurrent = !!current && !themes.some((t) => t.label === current);

  return (
    <div className="themes">
      <div className="themes__head">
        <span className="themes__label">保存テーマ</span>
        {themes.length > 0 && (
          <button type="button" className="textbutton" onClick={() => setEditing((v) => !v)}>
            {editing ? "完了" : "編集"}
          </button>
        )}
      </div>
      <ul className="chips">
        {!state && <li className="chip chip--placeholder">読み込み中…</li>}
        {themes.map((t) => (
          <li key={t.id}>
            {editing ? (
              <span className="chip chip--editing">
                {t.label}
                <button
                  type="button"
                  aria-label={`${t.label}を削除`}
                  onClick={() => void setThemes(themes.filter((x) => x.id !== t.id))}
                >
                  <Icon name="close" size={14} />
                </button>
              </span>
            ) : (
              <button type="button" className={`chip ${current === t.label ? "is-active" : ""}`} onClick={() => onPick(t.label)}>
                {t.label}
              </button>
            )}
          </li>
        ))}
        <li>
          {adding ? (
            <form onSubmit={onSubmit} className="chip-form">
              <input
                autoFocus
                className="chip-form__input"
                value={draft}
                maxLength={40}
                placeholder="テーマ名"
                onChange={(e) => setDraft(e.target.value)}
                onBlur={() => !draft && setAdding(false)}
                aria-label="追加するテーマ"
              />
              <button type="submit" className="chip chip--add">
                追加
              </button>
            </form>
          ) : (
            <button
              type="button"
              className="chip chip--add"
              onClick={() => {
                setDraft(canSaveCurrent ? current : pendingQuery.trim() && !themes.some((t) => t.label === pendingQuery.trim()) ? pendingQuery.trim() : "");
                setAdding(true);
              }}
            >
              <Icon name="plus" size={14} />
              テーマを追加
            </button>
          )}
        </li>
      </ul>
    </div>
  );
}
