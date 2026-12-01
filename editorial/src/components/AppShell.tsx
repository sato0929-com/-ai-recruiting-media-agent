"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useAppState } from "@/lib/client/AppState";
import { ConnectionPanel } from "./ConnectionPanel";
import { Icon } from "./Icon";

const NAV = [
  { href: "/", label: "探す", icon: "search" as const },
  { href: "/saved", label: "保存", icon: "bookmark" as const },
  { href: "/drafts", label: "下書き", icon: "list" as const },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { toasts, state } = useAppState();
  const [showStatus, setShowStatus] = useState(false);
  const isWrite = pathname.startsWith("/write");
  const isLogin = pathname === "/login";
  const counts: Record<string, number | undefined> = {
    "/saved": state?.saved.length,
    "/drafts": state?.drafts.filter((d) => d.status !== "posted").length,
  };

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <div className={`shell ${isWrite ? "shell--write" : ""}`}>
      <header className="topbar">
        <div className="topbar__inner">
          <Link href="/" className="brand" aria-label="LIFTER Editorial トップへ">
            LIFTER <span>Editorial</span>
          </Link>
          {!isLogin && <nav className="topnav" aria-label="メイン">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className={`topnav__item ${isActive(n.href) ? "is-active" : ""}`}>
                {n.label}
                {counts[n.href] ? <span className="count">{counts[n.href]}</span> : null}
              </Link>
            ))}
          </nav>}
          {!isLogin && (
            <button type="button" className="status-button" onClick={() => setShowStatus(true)} aria-label="接続状況">
              <Icon name="plug" />
              <span className="status-button__label">接続状況</span>
            </button>
          )}
        </div>
      </header>

      <main className="main">{children}</main>

      {!isWrite && !isLogin && (
        <nav className="bottomnav" aria-label="メイン">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={`bottomnav__item ${isActive(n.href) ? "is-active" : ""}`}>
              <Icon name={n.icon} />
              <span>{n.label}</span>
              {counts[n.href] ? <span className="bottomnav__count">{counts[n.href]}</span> : null}
            </Link>
          ))}
        </nav>
      )}

      {showStatus && <ConnectionPanel onClose={() => setShowStatus(false)} />}

      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast--${t.kind}`}>
            {t.kind === "success" && <Icon name="check" />}
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}
