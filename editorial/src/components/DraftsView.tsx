"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAppState } from "@/lib/client/AppState";
import { finalText, openXComposer, primaryActionLabel, runPrimaryAction } from "@/lib/client/postActions";
import { loadPref, savePref } from "@/lib/client/session";
import { addDays, mondayOf, shortDateJa, todayYmd } from "@/lib/text/dates";
import { truncate } from "@/lib/text/normalize";
import { X_MAX_WEIGHT, xWeightedLength } from "@/lib/text/xLength";
import { FORMAT_LABEL, STATUS_LABEL, type Draft, type DraftStatus } from "@/lib/types";
import { Icon } from "./Icon";

export function DraftsView() {
  const { state, loadError } = useAppState();
  const today = todayYmd();
  const [weekStart, setWeekStart] = useState(() => mondayOf(today));
  const [showPosted, setShowPosted] = useState(true);
  useEffect(() => setShowPosted(loadPref("showPosted") !== "0"), []);

  const drafts = state?.drafts ?? [];
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const weekEnd = days[6];
  const inWeek = drafts.filter((d) => d.scheduledDate && d.scheduledDate >= weekStart && d.scheduledDate <= weekEnd);
  const visibleInWeek = showPosted ? inWeek : inWeek.filter((d) => d.status !== "posted");
  const unscheduled = drafts.filter((d) => !d.scheduledDate && (showPosted || d.status !== "posted"));
  const overdue = drafts.filter((d) => d.scheduledDate && d.scheduledDate < today && d.status !== "posted" && !(d.scheduledDate >= weekStart && d.scheduledDate <= weekEnd));
  const count = (s: DraftStatus) => inWeek.filter((d) => d.status === s).length;
  const emptyDays = days.filter((day) => day >= today && !inWeek.some((d) => d.scheduledDate === day)).length;

  return (
    <div className="page page--drafts">
      <header className="page-head">
        <h1>下書き</h1>
        <p className="muted">1週間分をまとめて確認し、1日1本を手動で投稿します。予定日は編集計画で、自動投稿・予約はしません。</p>
      </header>
      {loadError && <p className="notice notice--error">{loadError}</p>}

      <div className="weekbar">
        <button type="button" className="icon-button" aria-label="前の週" onClick={() => setWeekStart(addDays(weekStart, -7))}>
          <Icon name="chevronLeft" />
        </button>
        <div className="weekbar__range">
          <strong>
            {shortDateJa(weekStart)} 〜 {shortDateJa(weekEnd)}
          </strong>
          {weekStart !== mondayOf(today) && (
            <button type="button" className="textbutton" onClick={() => setWeekStart(mondayOf(today))}>
              今週へ
            </button>
          )}
        </div>
        <button type="button" className="icon-button" aria-label="次の週" onClick={() => setWeekStart(addDays(weekStart, 7))}>
          <Icon name="chevronRight" />
        </button>
      </div>

      <div className="weekstats">
        <span>
          下書き <strong>{count("draft")}</strong>
        </span>
        <span>
          投稿待ち <strong>{count("ready")}</strong>
        </span>
        <span>
          投稿済み <strong>{count("posted")}</strong>
        </span>
        <span>
          空き日 <strong>{emptyDays}</strong>
        </span>
        <label className="toggle">
          <input
            type="checkbox"
            checked={showPosted}
            onChange={(e) => {
              setShowPosted(e.target.checked);
              savePref("showPosted", e.target.checked ? "1" : "0");
            }}
          />
          投稿済みも表示
        </label>
      </div>

      {!state && !loadError && <p className="muted">読み込み中…</p>}

      {state && drafts.length === 0 && (
        <div className="state state--empty">
          <p className="state__title">まだ下書きはありません</p>
          <p className="muted">
            <Link href="/" className="textlink">
              探す
            </Link>
            で情報を選び、「投稿案を作る」から下書きを保存すると、ここに予定日順で並びます。
          </p>
        </div>
      )}

      {overdue.length > 0 && (
        <section className="dayblock dayblock--overdue">
          <h2 className="dayblock__date">予定日を過ぎた未投稿</h2>
          <ul className="draft-list">
            {overdue.map((d) => (
              <DraftRow key={d.id} draft={d} />
            ))}
          </ul>
        </section>
      )}

      {drafts.length > 0 && (
        <div className="week">
          {days.map((day) => {
            const list = visibleInWeek.filter((d) => d.scheduledDate === day);
            return (
              <section key={day} className={`dayblock ${day === today ? "is-today" : ""} ${day < today ? "is-past" : ""}`}>
                <h2 className="dayblock__date">
                  {shortDateJa(day)}
                  {day === today && <span className="today">今日</span>}
                </h2>
                {list.length === 0 ? (
                  <p className="dayblock__empty">{day >= today ? "空き" : "—"}</p>
                ) : (
                  <ul className="draft-list">
                    {list.map((d) => (
                      <DraftRow key={d.id} draft={d} />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}

      {unscheduled.length > 0 && (
        <section className="dayblock">
          <h2 className="dayblock__date">予定日なし</h2>
          <ul className="draft-list">
            {unscheduled.map((d) => (
              <DraftRow key={d.id} draft={d} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function DraftRow({ draft: d }: { draft: Draft }) {
  const { upsertDraft, removeDraft, toast } = useAppState();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState(d.body);
  const [askPosted, setAskPosted] = useState(false);
  const changed = body !== d.body;

  const save = async (patch: Partial<Draft>, message?: string) => {
    const ok = await upsertDraft({ ...d, ...patch });
    if (ok && message) toast(message, "success");
    return ok;
  };

  const primary = async () => {
    const current = { ...d, body };
    if (current.format === "link" && !current.linkUrl) {
      toast("記事URLがありません。編集画面で入力してください", "error");
      return;
    }
    const r = await runPrimaryAction(current);
    if (!r.copied) {
      toast("コピーできませんでした。本文を長押ししてコピーしてください", "error");
      return;
    }
    toast(d.format === "quote" ? "コメントをコピーしました。元投稿で「引用」を選んで貼り付けてください" : "本文と記事URLをコピーしました", "success");
    if (d.status !== "posted") setAskPosted(true);
  };

  const len = xWeightedLength(finalText({ ...d, body }));
  const opening = d.body.split("\n").find((l) => l.trim()) ?? "";

  return (
    <li className={`draft ${open ? "is-open" : ""} draft--${d.status}`}>
      <button type="button" className="draft__summary" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="draft__meta">
          <span className={`status status--${d.status}`}>{STATUS_LABEL[d.status]}</span>
          <span className="draft__format">{FORMAT_LABEL[d.format]}</span>
          {d.candidate.isDemo && <span className="demo-badge">デモ</span>}
        </span>
        <span className="draft__opening">{truncate(opening, 60)}</span>
        <span className="draft__source">
          出典:{d.candidate.source}「{truncate(d.candidate.title, 34)}」
        </span>
        <Icon name="chevronDown" size={16} />
      </button>

      <div className="draft__primary">
        <button type="button" className="btn btn--primary btn--sm" onClick={primary}>
          <Icon name="copy" size={15} />
          {primaryActionLabel(d.format)}
        </button>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={() => {
            if (d.format === "link" && !d.linkUrl) {
              toast("記事URLがありません。編集画面で入力してください", "error");
              return;
            }
            openXComposer({ ...d, body });
            if (d.status !== "posted") setAskPosted(true);
          }}
        >
          <Icon name="external" size={15} />
          Xで投稿
        </button>
        {askPosted && (
          <span className="draft__ask">
            投稿しましたか?
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={async () => {
                if (await save({ status: "posted", postedAt: new Date().toISOString() }, "投稿済みにしました")) setAskPosted(false);
              }}
            >
              投稿済みにする
            </button>
            <button type="button" className="textbutton" onClick={() => setAskPosted(false)}>
              まだ
            </button>
          </span>
        )}
      </div>

      {open && (
        <div className="draft__edit">
          <label className="label" htmlFor={`b_${d.id}`}>
            本文
          </label>
          <textarea id={`b_${d.id}`} className="textarea textarea--editor" rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
          <div className="draft__row">
            <span className={`counter ${len > X_MAX_WEIGHT ? "is-over" : ""}`}>
              {len}/{X_MAX_WEIGHT}
            </span>
            {changed && (
              <>
                <button type="button" className="textbutton" onClick={() => setBody(d.body)}>
                  元に戻す
                </button>
                <button type="button" className="btn btn--primary btn--sm" onClick={() => void save({ body, bodyEdited: true }, "本文を保存しました")}>
                  本文を保存
                </button>
              </>
            )}
          </div>

          <div className="draft__grid">
            <div className="field">
              <label className="label" htmlFor={`d_${d.id}`}>
                投稿予定日
              </label>
              <input
                id={`d_${d.id}`}
                className="input input--date"
                type="date"
                value={d.scheduledDate ?? ""}
                onChange={(e) => void save({ scheduledDate: e.target.value || null }, "予定日を変更しました")}
              />
            </div>
            <div className="field">
              <span className="label">状態</span>
              <div className="segmented segmented--small" role="group" aria-label="状態">
                {(["draft", "ready", "posted"] as DraftStatus[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={d.status === s ? "is-active" : ""}
                    aria-pressed={d.status === s}
                    onClick={() =>
                      void save({ status: s, postedAt: s === "posted" ? (d.postedAt ?? new Date().toISOString()) : null }, `「${STATUS_LABEL[s]}」にしました`)
                    }
                  >
                    {STATUS_LABEL[s]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="draft__links">
            <a href={d.candidate.url} target="_blank" rel="noopener noreferrer" className="textlink">
              出典を開く <Icon name="external" size={14} />
            </a>
            {d.format === "quote" && d.candidate.xPost && (
              <a href={d.candidate.xPost.url} target="_blank" rel="noopener noreferrer" className="textlink">
                元投稿を開く <Icon name="external" size={14} />
              </a>
            )}
            <Link href={`/write?d=${encodeURIComponent(d.id)}`} className="textlink">
              <Icon name="pen" size={14} />
              編集画面で開く
            </Link>
            <button
              type="button"
              className="textbutton textbutton--danger"
              onClick={async () => {
                if (window.confirm("この下書きを削除しますか?")) {
                  if (await removeDraft(d.id)) toast("削除しました");
                }
              }}
            >
              <Icon name="trash" size={14} />
              削除
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
