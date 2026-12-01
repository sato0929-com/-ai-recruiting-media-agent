"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppState } from "@/lib/client/AppState";
import { openXComposer, runPrimaryAction } from "@/lib/client/postActions";
import { clearBackup, loadBackup, recallCandidate, saveBackup } from "@/lib/client/session";
import { useKeyboardInset } from "@/lib/client/useKeyboardInset";
import type { GenerateResponse } from "@/lib/generate/shared";
import { displayDate, nextOpenDate } from "@/lib/text/dates";
import { lintPost } from "@/lib/text/lint";
import { stripSourceSuffix } from "@/lib/text/normalize";
import { STATUS_LABEL, type Candidate, type Draft, type PostFormat, type Variant } from "@/lib/types";
import { finalText } from "@/lib/client/postActions";
import { Icon } from "./Icon";
import { buildUserMessage, SYSTEM_PROMPT } from "@/lib/generate/prompt";
import { copyText } from "@/lib/client/postActions";
import { PostPreview } from "./PostPreview";

type GenState = { phase: "idle" } | { phase: "loading" } | { phase: "error"; message: string; canDemo: boolean };

function newDraft(c: Candidate, takenDates: (string | null)[]): Draft {
  const now = new Date().toISOString();
  return {
    id: `d_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    candidate: c,
    format: c.kind === "x" ? "quote" : "link",
    linkUrl: c.kind === "article" ? c.url : (c.linkedArticleUrl ?? ""),
    userNote: "",
    articleNotes: "",
    variants: [],
    selectedVariantId: null,
    body: "",
    bodyEdited: false,
    manualVersions: [],
    generation: null,
    scheduledDate: nextOpenDate(takenDates),
    status: "draft",
    postedAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

/** 保存の要否判定に使う(更新日時は比較しない) */
function contentKey(d: Draft | null): string {
  if (!d) return "";
  const { updatedAt: _u, ...rest } = d;
  return JSON.stringify(rest);
}

export function WriteView() {
  const params = useSearchParams();
  const router = useRouter();
  const { state, status, upsertDraft, toast } = useAppState();
  const draftParam = params.get("d");
  const candParam = params.get("c");
  const backupKey = draftParam ? `d:${draftParam}` : candParam ? `c:${candParam}` : null;

  const [w, setW] = useState<Draft | null>(null);
  const [savedKey, setSavedKey] = useState<string>("");
  const [missing, setMissing] = useState(false);
  const [restored, setRestored] = useState(false);
  const [gen, setGen] = useState<GenState>({ phase: "idle" });
  const [genNotice, setGenNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(true);
  /** コメントの書き方: アプリで自動(API) / claude.aiで(月額プラン) / 自分で書く */
  const [mode, setMode] = useState<"auto" | "chat" | "manual">("auto");
  const [askPosted, setAskPosted] = useState(false);
  const [metaBusy, setMetaBusy] = useState(false);
  const [metaError, setMetaError] = useState<string | null>(null);
  const initialized = useRef(false);
  const kb = useKeyboardInset();
  const editorRef = useRef<HTMLTextAreaElement>(null);

  // スマホでは元情報を最初は折りたたむ
  useEffect(() => {
    setSourceOpen(window.matchMedia("(min-width: 960px)").matches);
  }, []);

  // 初期化:下書き or 候補から作業用の原稿を用意し、未保存のバックアップがあれば復元
  useEffect(() => {
    if (initialized.current || !state) return;
    let base: Draft | null = null;
    let persisted: Draft | null = null;
    if (draftParam) {
      persisted = state.drafts.find((d) => d.id === draftParam) ?? null;
      base = persisted;
    } else if (candParam) {
      const c = state.saved.find((s) => s.id === candParam) ?? recallCandidate(candParam);
      if (c) base = newDraft(c, state.drafts.map((d) => d.scheduledDate));
    }
    if (!base) {
      setMissing(true);
      initialized.current = true;
      return;
    }
    const backup = backupKey ? loadBackup<Draft>(backupKey) : null;
    if (backup && backup.candidate?.id === base.candidate.id && contentKey(backup) !== contentKey(persisted ?? base)) {
      const persistedTime = persisted ? Date.parse(persisted.updatedAt) : 0;
      if (!persisted || Date.parse(backup.updatedAt) >= persistedTime) {
        base = { ...backup, id: persisted?.id ?? backup.id };
        setRestored(true);
      }
    }
    setW(base);
    setMode(base.variants.length === 0 && base.body.trim() ? "manual" : "auto");
    setSavedKey(persisted ? contentKey(persisted) : "");
    initialized.current = true;
  }, [state, draftParam, candParam, backupKey]);

  // 入力のたびに端末内へバックアップ(保存失敗・再読み込みでも消えない)
  useEffect(() => {
    if (!w || !backupKey) return;
    const t = setTimeout(() => saveBackup(backupKey, { ...w, updatedAt: new Date().toISOString() }), 250);
    return () => clearTimeout(t);
  }, [w, backupKey]);

  const dirty = !!w && contentKey(w) !== savedKey && (w.body.trim() !== "" || w.userNote.trim() !== "" || w.variants.length > 0 || savedKey !== "");

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const update = useCallback((patch: Partial<Draft>) => setW((cur) => (cur ? { ...cur, ...patch } : cur)), []);

  const selected = useMemo(() => w?.variants.find((v) => v.id === w.selectedVariantId) ?? null, [w]);

  const generationLive = status?.generation.mode === "live";

  const generate = async (forceDemo = false) => {
    if (!w) return;
    setGen({ phase: "loading" });
    setGenNotice(null);
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          candidate: w.candidate,
          userNote: w.userNote,
          articleNotes: w.articleNotes,
          format: w.format,
          allowDemo: forceDemo || !generationLive,
          research: w.research ?? null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<GenerateResponse> & { error?: string; code?: string };
      if (!res.ok || !data.variants) {
        setGen({ phase: "error", message: data.error || "生成に失敗しました", canDemo: data.code === "unconfigured" });
        return;
      }
      const variants = data.variants;
      setW((cur) => {
        if (!cur) return cur;
        const keepManual = cur.bodyEdited && cur.body.trim() !== "";
        const research = data.research ?? cur.research ?? null;
        // 元記事が見つかったら、Google ニュース経由のURLを元記事のURLに差し替える
        const linkUrl =
          research?.found && research.sourceUrl && /news\.google\.com/.test(cur.linkUrl) ? research.sourceUrl : cur.linkUrl;
        return {
          ...cur,
          variants,
          research,
          linkUrl,
          generation: {
            mode: data.mode!,
            model: data.model,
            contentLevel: data.contentLevel!,
            generatedAt: data.generatedAt!,
            hadUserNote: cur.userNote.trim() !== "",
          },
          // 手で直した原稿は残す。未編集なら A案を原稿に入れる
          selectedVariantId: keepManual ? null : variants[0].id,
          body: keepManual ? cur.body : variants[0].body,
          bodyEdited: keepManual,
        };
      });
      setGenNotice(
        [data.notice, w.bodyEdited && w.body.trim() ? "手で直した原稿はそのまま残しています。案を選ぶと置き換わります(直した原稿は「手直し版」に残ります)。" : ""]
          .filter(Boolean)
          .join(" "),
      );
      setGen({ phase: "idle" });
    } catch {
      setGen({ phase: "error", message: "サーバーに接続できませんでした。入力内容は残っています。", canDemo: false });
    }
  };

  const chooseVariant = (v: Variant) => {
    if (!w) return;
    const manual = w.bodyEdited && w.body.trim() !== "" && !w.manualVersions.some((m) => m.body === w.body);
    update({
      selectedVariantId: v.id,
      body: v.body,
      bodyEdited: false,
      manualVersions: manual ? [{ body: w.body, savedAt: new Date().toISOString() }, ...w.manualVersions].slice(0, 5) : w.manualVersions,
    });
    if (manual) toast("直した原稿を「手直し版」に残しました");
  };

  const restoreManual = (body: string) => {
    update({ body, bodyEdited: true, selectedVariantId: null });
  };

  const onBodyChange = (body: string) => {
    update({ body, bodyEdited: selected ? body !== selected.body : body.trim() !== "" });
  };

  const save = async () => {
    if (!w) return;
    if (!w.body.trim()) {
      toast("本文が空です。案を選ぶか本文を入力してください", "error");
      editorRef.current?.focus();
      return;
    }
    setSaving(true);
    const ok = await upsertDraft(w);
    setSaving(false);
    if (!ok) return;
    setSavedKey(contentKey(w));
    setRestored(false);
    if (backupKey) clearBackup(backupKey);
    toast("下書きを保存しました", "success");
    if (!draftParam) router.replace(`/write?d=${encodeURIComponent(w.id)}`);
  };

  const copy = async () => {
    if (!w) return;
    if (!w.body.trim()) {
      toast("本文が空です", "error");
      return;
    }
    if (w.format === "link" && !w.linkUrl.trim()) {
      toast("記事URLを入力してください", "error");
      return;
    }
    const r = await runPrimaryAction(w);
    if (!r.copied) toast("コピーできませんでした。本文を長押ししてコピーしてください", "error");
    else toast(w.format === "quote" ? "コメントをコピーしました。開いた元投稿で「引用」を選んで貼り付けてください" : "本文と記事URLをコピーしました", "success");
  };

  const postToX = () => {
    if (!w) return;
    if (!w.body.trim()) {
      toast("本文が空です", "error");
      editorRef.current?.focus();
      return;
    }
    if (w.format === "link" && !w.linkUrl.trim()) {
      toast("記事URLを入力してください", "error");
      return;
    }
    openXComposer(w);
    if (w.status !== "posted") setAskPosted(true);
  };

  const markPosted = async () => {
    if (!w) return;
    const next: Draft = { ...w, status: "posted", postedAt: new Date().toISOString() };
    const ok = await upsertDraft(next);
    if (!ok) return;
    setW(next);
    setSavedKey(contentKey(next));
    setAskPosted(false);
    if (backupKey) clearBackup(backupKey);
    toast("投稿済みにしました", "success");
    if (!draftParam) router.replace(`/write?d=${encodeURIComponent(next.id)}`);
  };

  /** claude.ai(月額プラン)で案を作るための依頼文をコピーして開く */
  const openClaudeChat = async () => {
    if (!w) return;
    const request = [
      SYSTEM_PROMPT,
      "",
      "# 依頼",
      `まず元記事を開いて本文を読んでください(開けない場合は見出しと媒体名で検索して同じ記事を探してください): ${w.linkUrl || w.candidate.url}`,
      "本文に書かれている事実をもとに、A・B・Cの3案を作り、それぞれ「A案:」「B案:」「C案:」の見出しを付けて、投稿本文だけを出してください。",
      "",
      buildUserMessage(w.candidate, w.userNote, w.articleNotes, w.format, w.research),
    ].join("\n");
    const copied = await copyText(request);
    // 入力欄に入った状態で開けるよう q も付ける(入らない場合は貼り付けで使う)
    const url = request.length < 6000 ? `https://claude.ai/new?q=${encodeURIComponent(request)}` : "https://claude.ai/new";
    window.open(url, "_blank", "noopener,noreferrer");
    toast(copied ? "依頼文をコピーしました。claude.ai に貼り付けて送信してください" : "コピーできませんでした", copied ? "success" : "error");
  };

  const fetchMeta = async () => {
    if (!w) return;
    setMetaBusy(true);
    setMetaError(null);
    try {
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: w.linkUrl || w.candidate.url, metaOnly: true }),
      });
      const data = (await res.json()) as { description?: string; finalUrl?: string; error?: string };
      if (!res.ok) throw new Error(data.error || "取得できませんでした");
      if (!data.description) throw new Error("このページには概要(description)がありませんでした。要点を貼り付けてください。");
      update({ articleNotes: w.articleNotes.trim() ? `${w.articleNotes.trim()}\n${data.description}` : data.description });
    } catch (e) {
      setMetaError(e instanceof Error ? e.message : "取得できませんでした");
    } finally {
      setMetaBusy(false);
    }
  };

  if (!state) return <div className="page"><p className="muted">読み込み中…</p></div>;
  if (missing || !w) {
    return (
      <div className="page">
        <div className="state state--empty">
          <p className="state__title">元情報が見つかりませんでした</p>
          <p className="muted">検索結果の有効期限が切れたか、下書きが削除された可能性があります。</p>
          <div className="state__actions">
            <Link href="/" className="btn btn--primary">探す</Link>
            <Link href="/drafts" className="btn btn--ghost">下書き</Link>
          </div>
        </div>
      </div>
    );
  }

  const c = w.candidate;
  const canQuote = !!c.xPost;
  const sourceTexts = [c.summary, c.xPost?.text ?? "", w.articleNotes].filter(Boolean);
  const issues = w.body.trim() ? lintPost(w.body, { sourceTexts, fullPost: finalText(w) }) : [];
  const isGoogleNewsUrl = /news\.google\.com/.test(w.linkUrl);
  const otherDraft = !draftParam ? state.drafts.find((d) => d.candidate.id === c.id && d.status !== "posted") : undefined;

  return (
    <div className="page page--write">
      <div className="write-head">
        <button
          type="button"
          className="backlink"
          onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))}
        >
          <Icon name="back" size={16} />
          戻る
        </button>
        <span className="write-head__title">{draftParam ? "下書きを編集" : "投稿案を作る"}</span>
        {draftParam && <span className={`status status--${w.status}`}>{STATUS_LABEL[w.status]}</span>}
      </div>

      {restored && <p className="notice">前回保存していない入力を復元しました。</p>}
      {otherDraft && (
        <p className="notice">
          この元情報の下書きがすでにあります。
          <Link href={`/write?d=${otherDraft.id}`} className="textlink">
            その下書きを開く
          </Link>
        </p>
      )}

      <div className="write-grid">
        {/* 元情報 */}
        <aside className={`source ${sourceOpen ? "is-open" : ""}`} aria-label="元情報">
          <button type="button" className="source__toggle" onClick={() => setSourceOpen((v) => !v)} aria-expanded={sourceOpen}>
            <span className="source__toggle-label">元情報</span>
            <span className="source__toggle-title">{stripSourceSuffix(c.title)}</span>
            <Icon name="chevronDown" size={16} />
          </button>
          <div className="source__body">
            <div className="cand__meta">
              <span className={`kind kind--${c.kind}`}>{c.kind === "article" ? "記事・調査" : "X投稿"}</span>
              <span>{c.source}</span>
              <span aria-hidden="true">·</span>
              <time>{displayDate(c.publishedAt)}</time>
              {c.isDemo && <span className="demo-badge">デモ</span>}
            </div>
            <h1 className="source__title">{c.title}</h1>
            {c.kind === "article" ? (
              c.summary ? (
                <div className="source__section">
                  <h2 className="label">要点(取得元の概要)</h2>
                  <p className="source__summary">{c.summary}</p>
                </div>
              ) : (
                <p className="notice notice--quiet">取得できたのは見出しと媒体名だけです。元記事を開いて、必要な事実を下の「記事メモ」に貼り付けると、生成の根拠になります。</p>
              )
            ) : (
              <div className="source__section">
                <h2 className="label">投稿本文</h2>
                <p className="source__post">{c.xPost?.text || c.summary}</p>
              </div>
            )}
            {w.research && (
              <div className="source__section research">
                <h2 className="label">AIが元記事から読み取った事実</h2>
                {w.research.found ? (
                  <>
                    <ul className="research__facts">
                      {w.research.facts.map((f) => (
                        <li key={f}>{f}</li>
                      ))}
                    </ul>
                    {w.research.sourceUrl && (
                      <a href={w.research.sourceUrl} target="_blank" rel="noopener noreferrer" className="textlink">
                        読んだ記事:{w.research.sourceTitle ?? w.research.sourceUrl}
                        <Icon name="external" size={14} />
                      </a>
                    )}
                    <p className="hint">AIの読み取りです。投稿前に、元記事で数字や表現を確認してください。</p>
                  </>
                ) : (
                  <p className="hint">元記事の本文を見つけられませんでした。見出しの範囲で作成しています。必要なら下の「記事メモ」に要点を貼り付けてください。</p>
                )}
              </div>
            )}
            {c.kind === "article" && c.xPost && (
              <div className="source__section">
                <h2 className="label">この記事を紹介したX投稿</h2>
                <p className="source__post">
                  <strong>{c.xPost.authorName}</strong>
                  {c.xPost.text}
                </p>
              </div>
            )}
            <div className="source__links">
              <a href={c.url} target="_blank" rel="noopener noreferrer" className="textlink">
                {c.kind === "article" ? "元記事を開く" : "元投稿を開く"}
                <Icon name="external" size={14} />
              </a>
              {c.kind === "article" && c.xPost && (
                <a href={c.xPost.url} target="_blank" rel="noopener noreferrer" className="textlink">
                  X投稿を開く
                  <Icon name="external" size={14} />
                </a>
              )}
            </div>
            <div className="field">
              <label className="label" htmlFor="notes">
                記事メモ(任意)
              </label>
              <textarea
                id="notes"
                className="textarea textarea--small"
                rows={3}
                placeholder="元記事で確認した事実や数字を貼り付け。ここに書いた内容は事実の根拠として使われます。"
                value={w.articleNotes}
                onChange={(e) => update({ articleNotes: e.target.value })}
              />
              {c.kind === "article" && !c.isDemo && (
                <button type="button" className="textbutton" onClick={fetchMeta} disabled={metaBusy}>
                  {metaBusy ? "取得中…" : "元記事から概要を取得"}
                </button>
              )}
              {metaError && <p className="field-error">{metaError}</p>}
            </div>
          </div>
        </aside>

        {/* 編集欄 */}
        <section className="editor" aria-label="編集">
          <div className="field">
            <label className="label label--strong" htmlFor="note">
              自分の一言<span className="optional">任意</span>
            </label>
            <textarea
              id="note"
              className="textarea"
              rows={3}
              placeholder="例:内定を出した日に、店舗見学の日程まで決める提案をしている"
              value={w.userNote}
              onChange={(e) => update({ userNote: e.target.value })}
            />
            <p className="hint">あなたの経験・判断として使うのは、ここに書いた内容だけです。空欄なら C案は「現場で確認したい問い」になります。</p>
          </div>

          <div className="field">
            <span className="label">投稿形式</span>
            <div className="segmented" role="group" aria-label="投稿形式">
              {(["link", "quote"] as PostFormat[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  className={w.format === f ? "is-active" : ""}
                  aria-pressed={w.format === f}
                  disabled={f === "quote" && !canQuote}
                  onClick={() => update({ format: f })}
                >
                  {f === "link" ? "記事リンク投稿" : "X引用投稿"}
                </button>
              ))}
            </div>
            {!canQuote && <p className="hint">引用できるX投稿が見つかっていないため、記事リンク投稿のみです。</p>}
          </div>

          <div className="field">
            <span className="label">コメントの書き方</span>
            <div className="segmented segmented--fill" role="group" aria-label="コメントの書き方">
              <button type="button" className={mode === "auto" ? "is-active" : ""} aria-pressed={mode === "auto"} onClick={() => setMode("auto")}>
                アプリで自動
              </button>
              <button type="button" className={mode === "chat" ? "is-active" : ""} aria-pressed={mode === "chat"} onClick={() => setMode("chat")}>
                claude.aiで
              </button>
              <button
                type="button"
                className={mode === "manual" ? "is-active" : ""}
                aria-pressed={mode === "manual"}
                onClick={() => {
                  setMode("manual");
                  setTimeout(() => editorRef.current?.focus(), 0);
                }}
              >
                自分で書く
              </button>
            </div>
          </div>

          {mode === "chat" && (
            <div className="chatflow">
              <p className="hint">
                ご契約中の Claude(月額プラン)で案を作ります。アプリ側の費用はかかりません。Claude が元記事を開いて読み、3案を出します。
              </p>
              <button type="button" className="btn btn--primary btn--block" onClick={() => void openClaudeChat()}>
                依頼文をコピーして claude.ai を開く
              </button>
              <ol className="chatflow__steps">
                <li>開いた claude.ai の入力欄に貼り付けて送信(すでに入っていればそのまま送信)</li>
                <li>気に入った案をコピー</li>
                <li>ここに戻って、下の「原稿」に貼り付け → 下書き保存</li>
              </ol>
            </div>
          )}

          {mode === "auto" && (
            <div className="generate">
              <button type="button" className="btn btn--primary btn--block" onClick={() => void generate()} disabled={gen.phase === "loading"}>
                {gen.phase === "loading"
                  ? "作成中…"
                  : !generationLive && status
                    ? w.variants.length
                      ? "見本を作り直す(AI未接続)"
                      : "見本を作る(AI未接続)"
                    : w.variants.length
                      ? "コメント案を作り直す"
                      : "記事を読んでコメント案を作る"}
              </button>
              {status && !generationLive && (
                <p className="hint hint--demo">
                  AI(Claude)が未接続のため、記事を読まない見本の文章になります。記事に沿った案にするには、Claude のAPIキーの設定が必要です。
                </p>
              )}
            </div>
          )}

          {mode === "auto" && gen.phase === "loading" && (
            <div className="gen-loading" aria-busy="true">
              <p>
                {generationLive && c.kind === "article" && !c.isDemo && !w.research
                  ? "元記事を探して本文を読み、切り口の違う3案を作っています…(1〜2分かかります)"
                  : "切り口の違う3案を作っています…"}
              </p>
              {["A", "B", "C"].map((a) => (
                <div key={a} className="variant variant--skeleton">
                  <span className="sk sk--meta" />
                  <span className="sk sk--text" />
                  <span className="sk sk--text sk--short" />
                </div>
              ))}
            </div>
          )}

          {mode === "auto" && gen.phase === "error" && (
            <div className="state state--error state--inline" role="alert">
              <p className="state__title">コメント案を作れませんでした</p>
              <p className="muted">{gen.message} 入力した内容はそのまま残っています。</p>
              <div className="state__actions">
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => void generate()}>
                  再試行
                </button>
                {gen.canDemo && (
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => void generate(true)}>
                    デモ生成で試す
                  </button>
                )}
              </div>
            </div>
          )}

          {mode === "auto" && w.variants.length > 0 && gen.phase !== "loading" && (
            <div className="variants">
              <div className="variants__head">
                <h2 className="label label--strong">3つの案から選ぶ</h2>
                {w.generation?.mode === "demo" && <span className="demo-badge">デモ生成</span>}
              </div>
              {genNotice && <p className="notice notice--quiet">{genNotice}</p>}
              <div role="radiogroup" aria-label="コメント案">
                {w.variants.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    role="radio"
                    aria-checked={w.selectedVariantId === v.id}
                    className={`variant ${w.selectedVariantId === v.id ? "is-selected" : ""}`}
                    onClick={() => chooseVariant(v)}
                  >
                    <span className="variant__label">
                      <span className="variant__angle">{v.angle}</span>
                      {v.label}
                    </span>
                    <span className="variant__body">{v.body}</span>
                  </button>
                ))}
              </div>
              {w.manualVersions.length > 0 && (
                <div className="manual-versions">
                  <span className="hint">手直し版:</span>
                  {w.manualVersions.map((m, i) => (
                    <button key={m.savedAt} type="button" className="chip chip--small" onClick={() => restoreManual(m.body)}>
                      手直し版{w.manualVersions.length - i}に戻す
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="field">
            <div className="label-row">
              <label className="label label--strong" htmlFor="body">
                原稿
              </label>
              {w.bodyEdited && <span className="hint">手で編集済み</span>}
            </div>
            <textarea
              id="body"
              ref={editorRef}
              className="textarea textarea--editor"
              rows={7}
              placeholder={
                mode === "manual"
                  ? "あなたの言葉で書いてください。記事に書かれた事実と、自分の意見を分けると伝わりやすくなります。"
                  : "案を選ぶとここに入ります。直接書いても構いません。"
              }
              value={w.body}
              onChange={(e) => onBodyChange(e.target.value)}
            />
            {issues.length > 0 && (
              <ul className="lint">
                {issues.map((i) => (
                  <li key={i.code}>{i.message}</li>
                ))}
              </ul>
            )}
          </div>

          {w.format === "link" && (
            <div className="field">
              <label className="label" htmlFor="linkurl">
                記事URL(投稿に添える)
              </label>
              <input id="linkurl" className="input" type="url" inputMode="url" value={w.linkUrl} onChange={(e) => update({ linkUrl: e.target.value })} />
              {isGoogleNewsUrl && <p className="hint">Google ニュース経由のURLです。元記事を開いてURLを差し替えると、投稿のリンク表示が媒体名になります。</p>}
            </div>
          )}

          <PostPreview body={w.body} format={w.format} linkUrl={w.linkUrl} candidate={c} />

          <div className="field field--inline">
            <label className="label" htmlFor="date">
              投稿予定日
            </label>
            <input id="date" className="input input--date" type="date" value={w.scheduledDate ?? ""} onChange={(e) => update({ scheduledDate: e.target.value || null })} />
            <span className="hint">編集計画です。自動投稿はしません。</span>
          </div>

          {askPosted && (
            <div className="posted-ask" role="status">
              <span>Xで投稿しましたか?</span>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => void markPosted()}>
                投稿済みにする
              </button>
              <button type="button" className="textbutton" onClick={() => setAskPosted(false)}>
                まだ
              </button>
            </div>
          )}

          <div className="actionbar" style={kb ? { transform: `translateY(-${kb}px)` } : undefined}>
            <span className={`actionbar__state ${dirty ? "is-dirty" : ""}`}>{dirty ? "未保存" : savedKey ? "保存済み" : ""}</span>
            <button type="button" className="btn btn--ghost" onClick={copy} aria-label={w.format === "link" ? "本文と記事URLをコピー" : "コメントをコピーして元投稿を開く"}>
              <Icon name="copy" size={16} />
              コピー
            </button>
            <button type="button" className="btn btn--ghost" onClick={postToX}>
              <Icon name="external" size={16} />
              Xで投稿
            </button>
            <button type="button" className="btn btn--primary" onClick={save} disabled={saving}>
              {saving ? "保存中…" : "下書き保存"}
            </button>
          </div>
          <p className="hint actionbar__hint">
            「Xで投稿」は、本文と{w.format === "link" ? "記事URL" : "元投稿のURL"}を入れた状態でXの投稿画面を開きます(iPhoneではXアプリ)。投稿ボタンはご自身で押してください。コピーや画面を開くだけでは「投稿済み」になりません。
          </p>
        </section>
      </div>
    </div>
  );
}
