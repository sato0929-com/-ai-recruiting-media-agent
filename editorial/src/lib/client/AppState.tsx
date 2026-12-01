"use client";

// アプリの保存データ(テーマ・保存候補・下書き)と接続状況をまとめて持つ。
// 保存はサーバー(JSONファイル)に行い、画面は楽観的に更新する。失敗したらトーストで知らせて元に戻す。
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AppState, Candidate, Draft, StateOp, StatusResponse, Theme } from "../types";

type ToastKind = "info" | "success" | "error";
interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

interface Ctx {
  state: AppState | null;
  loadError: string | null;
  status: StatusResponse | null;
  reload: () => Promise<void>;
  setThemes: (themes: Theme[]) => Promise<boolean>;
  saveCandidate: (c: Candidate) => Promise<boolean>;
  unsaveCandidate: (id: string) => Promise<boolean>;
  upsertDraft: (d: Draft) => Promise<boolean>;
  removeDraft: (id: string) => Promise<boolean>;
  isSaved: (id: string) => boolean;
  toast: (message: string, kind?: ToastKind) => void;
  toasts: Toast[];
}

const AppStateContext = createContext<Ctx | null>(null);

/** ログインの有効期限が切れたら、いまの画面に戻れるようにしてログイン画面へ */
function goLogin() {
  const here = window.location.pathname + window.location.search;
  window.location.href = `/login?next=${encodeURIComponent(here)}`;
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);
  const stateRef = useRef<AppState | null>(null);
  stateRef.current = state;

  const toast = useCallback((message: string, kind: ToastKind = "info") => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, kind, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 5000 : 2400);
  }, []);

  const reload = useCallback(async () => {
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (res.status === 401) return goLogin();
      if (!res.ok) throw new Error();
      setState((await res.json()) as AppState);
      setLoadError(null);
    } catch {
      setLoadError("保存データを読み込めませんでした。サーバーが起動しているか確認してください。");
    }
  }, []);

  useEffect(() => {
    if (window.location.pathname === "/login") return;
    void reload();
    fetch("/api/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => s && setStatus(s as StatusResponse))
      .catch(() => undefined);
  }, [reload]);

  const send = useCallback(
    async (op: StateOp, optimistic: (s: AppState) => AppState, failMessage: string): Promise<boolean> => {
      const before = stateRef.current;
      if (before) setState(optimistic(before));
      try {
        const res = await fetch("/api/state", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(op),
        });
        if (res.status === 401) {
          goLogin();
          throw new Error();
        }
        if (!res.ok) throw new Error();
        setState((await res.json()) as AppState);
        return true;
      } catch {
        if (before) setState(before);
        toast(failMessage, "error");
        return false;
      }
    },
    [toast],
  );

  const value = useMemo<Ctx>(
    () => ({
      state,
      loadError,
      status,
      reload,
      toast,
      toasts,
      isSaved: (id) => !!state?.saved.some((c) => c.id === id),
      setThemes: (themes) => send({ op: "setThemes", themes }, (s) => ({ ...s, themes }), "テーマを保存できませんでした"),
      saveCandidate: (candidate) =>
        send(
          { op: "saveCandidate", candidate },
          (s) => ({ ...s, saved: [{ ...candidate, savedAt: new Date().toISOString() }, ...s.saved.filter((c) => c.id !== candidate.id)] }),
          "保存できませんでした",
        ),
      unsaveCandidate: (id) =>
        send({ op: "unsaveCandidate", id }, (s) => ({ ...s, saved: s.saved.filter((c) => c.id !== id) }), "保存を解除できませんでした"),
      upsertDraft: (draft) =>
        send(
          { op: "upsertDraft", draft },
          (s) => {
            const exists = s.drafts.some((d) => d.id === draft.id);
            return { ...s, drafts: exists ? s.drafts.map((d) => (d.id === draft.id ? draft : d)) : [...s.drafts, draft] };
          },
          "下書きを保存できませんでした。入力内容はこの端末に残っています。",
        ),
      removeDraft: (id) =>
        send({ op: "removeDraft", id }, (s) => ({ ...s, drafts: s.drafts.filter((d) => d.id !== id) }), "削除できませんでした"),
    }),
    [state, loadError, status, reload, toast, toasts, send],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): Ctx {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error("AppStateProvider が必要です");
  return ctx;
}
