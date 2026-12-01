"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { useAppState } from "@/lib/client/AppState";
import {
  loadPref,
  loadSearchSnapshot,
  rememberCandidates,
  saveSearchSnapshot,
  savePref,
  type Filter,
} from "@/lib/client/session";
import type { Candidate, SearchResponse } from "@/lib/types";
import { suggestRelated } from "@/lib/sources/related";
import { CandidateItem } from "./CandidateItem";
import { RelatedWords } from "./RelatedWords";
import { AlertFeeds } from "./AlertFeeds";
import { Icon } from "./Icon";
import { ThemeChips } from "./ThemeChips";
import { UrlImport } from "./UrlImport";

type Phase = "idle" | "loading" | "done" | "error";

export function SearchView() {
  const router = useRouter();
  const { toast, state, setThemes } = useAppState();
  /** テーマに保存した直後は、Googleアラートの登録欄を開いておく */
  const [alertsOpenFor, setAlertsOpenFor] = useState<string | null>(null);
  const themes = state?.themes;
  const PAGE = 30;
  const [shown, setShown] = useState(PAGE);
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<"live" | "demo">("live");
  const [filter, setFilter] = useState<Filter>("all");
  const [result, setResult] = useState<SearchResponse | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [fetchError, setFetchError] = useState<string | null>(null);
  const restoredScroll = useRef<number | null>(null);
  const reqId = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // 戻ってきたときに検索語・絞り込み・結果・スクロール位置を復元
  useEffect(() => {
    const snap = loadSearchSnapshot();
    const prefMode = loadPref("mode");
    if (snap) {
      setInput(snap.query);
      setMode(snap.mode);
      setFilter(snap.filter);
      if (snap.result) {
        setResult(snap.result);
        setPhase("done");
        restoredScroll.current = snap.scrollY;
      }
    } else if (prefMode === "demo") {
      setMode("demo");
    }
  }, []);

  useLayoutEffect(() => {
    if (restoredScroll.current !== null && phase === "done") {
      const y = restoredScroll.current;
      restoredScroll.current = null;
      requestAnimationFrame(() => window.scrollTo(0, y));
    }
  }, [phase, result]);

  const persist = useCallback(
    (patch: Partial<{ query: string; mode: "live" | "demo"; filter: Filter; result: SearchResponse | null }> = {}) => {
      saveSearchSnapshot({
        query: patch.query ?? result?.query ?? input,
        mode: patch.mode ?? mode,
        filter: patch.filter ?? filter,
        result: patch.result !== undefined ? patch.result : result,
        scrollY: window.scrollY,
      });
    },
    [input, mode, filter, result],
  );

  // スクロール位置は離れる直前にも保存する
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const onScroll = () => {
      if (t) clearTimeout(t);
      t = setTimeout(() => persist(), 200);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (t) clearTimeout(t);
    };
  }, [persist]);

  /** 保存テーマならテーマの関連ワード、なければ初期候補 */
  const relatedFor = useCallback(
    (q: string): string[] => {
      const theme = themes?.find((t) => t.label === q.trim());
      return theme?.related ?? suggestRelated(q);
    },
    [themes],
  );

  const alertsFor = useCallback((q: string): string[] => themes?.find((t) => t.label === q.trim())?.alerts ?? [], [themes]);

  const search = useCallback(
    async (q: string, m: "live" | "demo" = mode, relatedOverride?: string[], alertsOverride?: string[]) => {
      const query = q.trim();
      if (!query) {
        inputRef.current?.focus();
        return;
      }
      const id = ++reqId.current;
      setInput(query);
      setPhase("loading");
      setFetchError(null);
      inputRef.current?.blur();
      try {
        const related = relatedOverride ?? relatedFor(query);
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(query)}&mode=${m}&related=${encodeURIComponent(related.join(","))}` +
            `&alerts=${encodeURIComponent((alertsOverride ?? alertsFor(query)).join(" "))}`,
          { cache: "no-store" },
        );
        if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || `HTTP ${res.status}`);
        const data = (await res.json()) as SearchResponse;
        if (id !== reqId.current) return;
        rememberCandidates(data.items);
        setResult(data);
        setShown(PAGE);
        setPhase(data.failed ? "error" : "done");
        saveSearchSnapshot({ query, mode: m, filter, result: data, scrollY: 0 });
        window.scrollTo(0, 0);
      } catch {
        if (id !== reqId.current) return;
        setResult(null);
        setFetchError("検索サーバーに接続できませんでした。");
        setPhase("error");
      }
    },
    [mode, filter, relatedFor, alertsFor],
  );

  const changeAlerts = (next: string[]) => {
    if (!result || !themes) return;
    const theme = themes.find((t) => t.label === result.query);
    if (!theme) return;
    void setThemes(themes.map((t) => (t.id === theme.id ? { ...t, alerts: next } : t)));
    void search(result.query, mode, result.related, next);
  };

  /** 関連ワードを変えたら、保存テーマにも反映して検索し直す */
  const changeRelated = (next: string[]) => {
    if (!result) return;
    const theme = themes?.find((t) => t.label === result.query);
    if (theme && themes) void setThemes(themes.map((t) => (t.id === theme.id ? { ...t, related: next } : t)));
    void search(result.query, mode, next);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void search(input);
  };

  const switchMode = (m: "live" | "demo") => {
    setMode(m);
    savePref("mode", m);
    if (result || phase === "error") void search(result?.query ?? input, m);
  };

  const changeFilter = (f: Filter) => {
    setFilter(f);
    persist({ filter: f });
  };

  const onCompose = (c: Candidate) => {
    rememberCandidates([c]);
    persist();
    router.push(`/write?c=${encodeURIComponent(c.id)}`);
  };

  const items = result?.items ?? [];
  const counts = {
    all: items.length,
    article: items.filter((i) => i.kind === "article").length,
    x: items.filter((i) => i.kind === "x").length,
  };
  const visible = filter === "all" ? items : items.filter((i) => i.kind === filter);
  const xReport = result?.providers.find((p) => p.id === "x_api");
  const articleErrors = (result?.providers ?? []).filter((p) => p.kind === "article" && p.state === "error");
  const gnBlocked = articleErrors.some((p) => p.id === "google_news" && /拒否|503|429/.test(p.message ?? ""));
  const isTheme = !!result && !!themes?.some((t) => t.label === result.query);

  /** 今の検索語を保存テーマにして、Googleアラートの登録欄を開く */
  const saveAsThemeForAlerts = async () => {
    if (!result || !themes) return;
    const ok = await setThemes([
      ...themes,
      { id: `t_${Date.now().toString(36)}`, label: result.query, related: result.related ?? [] },
    ]);
    if (ok) {
      setAlertsOpenFor(result.query);
      toast(`「${result.query}」を保存テーマにしました`, "success");
    }
  };

  return (
    <div className="page page--search">
      <section className="hero">
        <form className="searchbox" onSubmit={onSubmit} role="search">
          <label htmlFor="q" className="visually-hidden">
            検索
          </label>
          <input
            id="q"
            ref={inputRef}
            className="searchbox__input"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            placeholder="今日は何について発信しますか？"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <button type="submit" className="searchbox__button" aria-label="検索" disabled={phase === "loading"}>
            <Icon name="search" size={22} />
          </button>
        </form>
        <ThemeChips current={result?.query ?? ""} onPick={(q) => void search(q)} pendingQuery={input} />
        <div className="hero__tools">
          <div className="segmented segmented--small" role="group" aria-label="データ">
            <button type="button" className={mode === "live" ? "is-active" : ""} onClick={() => switchMode("live")} aria-pressed={mode === "live"}>
              ライブ検索
            </button>
            <button type="button" className={mode === "demo" ? "is-active" : ""} onClick={() => switchMode("demo")} aria-pressed={mode === "demo"}>
              デモデータ
            </button>
          </div>
          <UrlImport onImported={(c) => onCompose(c)} onSaved={() => toast("保存しました", "success")} />
        </div>
      </section>

      {mode === "demo" && (
        <p className="notice notice--demo">
          <strong>デモ表示中</strong> サンプルデータです。実在の記事・投稿ではありません。
        </p>
      )}

      {phase === "idle" && (
        <section className="empty-state">
          <p className="empty-state__title">テーマを選ぶか、キーワードを入れてください。</p>
          <p className="muted">ニュース・調査記事とX投稿をまとめて探し、気になる情報からコメント案を作れます。採用以外のテーマ(生成AI、店舗経営など)も同じ検索窓で扱えます。</p>
        </section>
      )}

      {phase === "loading" && <ResultSkeleton />}

      {phase === "error" && (
        <section className="state state--error" role="alert">
          <p className="state__title">情報を取得できませんでした</p>
          <p className="muted">
            {fetchError ??
              "記事の取得元にすべて接続できませんでした。ネットワークを確認して再試行してください。(サンプルを検索結果として表示することはしません)"}
          </p>
          {result?.providers && (
            <ul className="state__list">
              {result.providers
                .filter((p) => p.state === "error")
                .map((p) => (
                  <li key={p.id}>
                    {p.label}:{p.message}
                  </li>
                ))}
            </ul>
          )}
          <div className="state__actions">
            <button type="button" className="btn btn--primary" onClick={() => void search(result?.query ?? input)}>
              <Icon name="refresh" size={16} />
              再試行
            </button>
            {mode === "live" && (
              <button type="button" className="btn btn--ghost" onClick={() => switchMode("demo")}>
                デモデータで試す
              </button>
            )}
          </div>
        </section>
      )}

      {phase === "done" && result && (
        <section className="results" aria-label="検索結果">
          <div className="results__head">
            <h2 className="results__query">
              「{result.query}」<span>{items.length}件</span>
            </h2>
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
                  onClick={() => changeFilter(key)}
                >
                  {label}
                  <span className="tabs__count">{counts[key]}</span>
                </button>
              ))}
            </div>
          </div>

          <RelatedWords
            words={result.related ?? []}
            isTheme={!!themes?.some((t) => t.label === result.query)}
            onChange={changeRelated}
          />

          {themes?.some((t) => t.label === result.query) && result.mode === "live" && (
            <AlertFeeds
              key={`${result.query}-${alertsOpenFor === result.query}`}
              feeds={alertsFor(result.query)}
              theme={result.query}
              onChange={changeAlerts}
              defaultOpen={alertsOpenFor === result.query}
            />
          )}

          <ProviderLine result={result} />

          <p className="x-search">
            自分のブラウザで探す:
            <a href={googleNewsUrl(result.query)} target="_blank" rel="noopener noreferrer" className="textlink">
              Google ニュースで「{result.query}」
            </a>
            <a href={xSearchUrl(result.query)} target="_blank" rel="noopener noreferrer" className="textlink">
              Xで「{result.query}」
            </a>
            → 気になる記事・投稿のリンクをコピー → 上の「コピーしたリンクを追加」で取り込めます(無料)。
          </p>

          {filter === "x" && xReport && xReport.state !== "ok" && result.mode === "live" && (
            <p className="notice">
              X投稿の自動検索は{xReport.state === "unconfigured" ? "未接続です(有料のため)" : `取得できませんでした(${xReport.message})`}。
              <a href={xSearchUrl(result.query)} target="_blank" rel="noopener noreferrer" className="textlink">
                Xで「{result.query}」を探す
              </a>
              と、Xの検索画面が開きます。気になる投稿で「共有 → リンクをコピー」して、上の「コピーしたリンクを追加」を押すと候補になります。
            </p>
          )}

          {articleErrors.length > 0 && visible.length > 0 && (
            <p className="notice notice--error">
              一部の媒体から取得できませんでした:{articleErrors.map((p) => `${p.label}(${p.message})`).join("、")}。表示しているのは取得できた分だけです。
            </p>
          )}

          {visible.length === 0 && articleErrors.length > 0 && filter !== "x" ? (
            <div className="state state--error" role="alert">
              <p className="state__title">記事を取得できなかったため、結果が出ていません</p>
              <ul className="state__list">
                {articleErrors.map((p) => (
                  <li key={p.id}>
                    {p.label}:{p.message}
                  </li>
                ))}
              </ul>
              {gnBlocked ? (
                <>
                  <p className="muted">
                    公開サーバーからは Google ニュースの検索を使えません(Google側がサーバーからの取得を拒否しています)。時間をおいても変わりません。
                    無料で記事を集めるには、このキーワードを保存テーマにして「Googleアラート」を登録してください(1回3分ほど)。
                  </p>
                  <div className="state__actions">
                    {isTheme ? (
                      <button type="button" className="btn btn--primary" onClick={() => setAlertsOpenFor(result.query)}>
                        Googleアラートを登録する
                      </button>
                    ) : (
                      <button type="button" className="btn btn--primary" onClick={() => void saveAsThemeForAlerts()}>
                        「{result.query}」をテーマに保存してGoogleアラートを登録
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <p className="muted">「該当する記事がない」のではなく、取得に失敗しています。少し時間をおいて再試行してください。</p>
                  <div className="state__actions">
                    <button type="button" className="btn btn--primary" onClick={() => void search(result.query, mode, result.related)}>
                      再試行
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : visible.length === 0 ? (
            <div className="state state--empty">
              <p className="state__title">該当する情報が見つかりませんでした</p>
              <p className="muted">
                取得はできましたが、該当する記事がありませんでした。語を短くする(例:「飲食店 人手不足」→「人手不足」)、カタカナ/英語の表記を変える(例:Indeed → インディード)、または関連ワードを追加してください。
              </p>
            </div>
          ) : (
            <ul className="cand-list">
              {visible.slice(0, shown).map((c) => (
                <CandidateItem key={c.id} candidate={c} onCompose={onCompose} />
              ))}
            </ul>
          )}
          {visible.length > shown && (
            <button type="button" className="btn btn--ghost btn--block more-button" onClick={() => setShown((n) => n + PAGE)}>
              もっと見る(残り{visible.length - shown}件)
            </button>
          )}
        </section>
      )}
    </div>
  );
}

/** Xアプリ/ブラウザで、日本語の最新投稿を検索した画面を開くURL(Xの通常の検索画面。無料) */
function xSearchUrl(q: string): string {
  return `https://x.com/search?q=${encodeURIComponent(`${q} lang:ja`)}&f=live`;
}

/** 自分のブラウザで Google ニュースの検索結果を開く(端末からのアクセスなので取得拒否の影響を受けない) */
function googleNewsUrl(q: string): string {
  return `https://news.google.com/search?q=${encodeURIComponent(q)}&hl=ja&gl=JP&ceid=JP:ja`;
}

function ProviderLine({ result }: { result: SearchResponse }) {
  const [open, setOpen] = useState(false);
  if (result.mode === "demo") return <p className="provider-line">検索対象:デモ用サンプル(実在しない媒体)</p>;
  const shown = result.providers.filter((p) => p.state !== "skipped");
  return (
    <div className="provider-line">
      <button type="button" className="provider-line__toggle" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        検索対象の媒体
        <span className="provider-line__summary">
          {shown
            .filter((p) => p.state !== "ok" || p.count > 0)
            .map((p) => (
            <span key={p.id} className={`dot dot--${p.state}`} title={p.message}>
              {p.label.replace(" 投稿検索", "")}
              {p.state === "ok" ? ` ${p.count}` : p.state === "unconfigured" ? " 未接続" : " 失敗"}
            </span>
            ))}
          <span className="provider-line__more">ほか{shown.filter((p) => p.state === "ok" && p.count === 0).length}媒体</span>
        </span>
        <Icon name="chevronDown" size={14} />
      </button>
      {open && (
        <ul className="provider-line__detail">
          {shown.map((p) => (
            <li key={p.id}>
              <strong>{p.label}</strong>
              {p.state === "ok" ? `${p.count}件` : p.state === "unconfigured" ? "未接続" : "取得失敗"}
              {p.message ? `(${p.message})` : ""}
            </li>
          ))}
          <li className="muted">同じ記事が複数の媒体・検索語に該当した場合は1件にまとめています。</li>
        </ul>
      )}
    </div>
  );
}

function ResultSkeleton() {
  return (
    <div className="skeleton" aria-busy="true" aria-label="検索中">
      <p className="skeleton__label">記事・調査とX投稿を探しています…(AI Web検索を使うときは20〜40秒ほどかかります)</p>
      {[0, 1, 2].map((i) => (
        <div key={i} className="skeleton__row">
          <span className="sk sk--meta" />
          <span className="sk sk--title" />
          <span className="sk sk--title sk--short" />
          <span className="sk sk--text" />
        </div>
      ))}
    </div>
  );
}
