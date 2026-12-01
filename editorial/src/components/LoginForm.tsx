"use client";

import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";

export function LoginForm() {
  const params = useSearchParams();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "ログインできませんでした");
      const next = params.get("next");
      // 同じサイト内のパスだけに戻す(外部サイトへの誘導を防ぐ)
      window.location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
    } catch (err) {
      setError(err instanceof Error ? err.message : "ログインできませんでした");
      setBusy(false);
    }
  };

  return (
    <div className="page login">
      <form className="login__card" onSubmit={submit}>
        <h1 className="login__title">ログイン</h1>
        <p className="muted">LIFTER Editorial を開くには、パスワードを入力してください。</p>
        <label className="label" htmlFor="password">
          パスワード
        </label>
        <input
          id="password"
          className="input"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoFocus
        />
        {error && <p className="field-error">{error}</p>}
        <button type="submit" className="btn btn--primary btn--block" disabled={busy || !password}>
          {busy ? "確認中…" : "ログイン"}
        </button>
        <p className="hint">ログインは30日間保持されます。</p>
      </form>
    </div>
  );
}
