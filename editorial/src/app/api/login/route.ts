import { NextResponse } from "next/server";
import { authEnabled, checkPassword, createSessionToken, SESSION_COOKIE, SESSION_MAX_AGE } from "@/lib/auth";

export const dynamic = "force-dynamic";

// 総当たり対策: 同じ接続元からの失敗が続いたら一定時間受け付けない(インスタンス内の簡易制限)
const WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILS = 8;
const fails = new Map<string, { count: number; first: number }>();

function clientKey(req: Request): string {
  return (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "local";
}

export async function POST(req: Request) {
  if (!authEnabled()) return NextResponse.json({ ok: true });
  const key = clientKey(req);
  const now = Date.now();
  const rec = fails.get(key);
  if (rec && now - rec.first < WINDOW_MS && rec.count >= MAX_FAILS) {
    return NextResponse.json({ error: "失敗が続いたため、しばらく時間をおいてお試しください" }, { status: 429 });
  }
  const body = (await req.json().catch(() => ({}))) as { password?: string };
  const ok = await checkPassword(String(body.password ?? ""));
  if (!ok) {
    const next = rec && now - rec.first < WINDOW_MS ? { count: rec.count + 1, first: rec.first } : { count: 1, first: now };
    fails.set(key, next);
    await new Promise((r) => setTimeout(r, 400));
    return NextResponse.json({ error: "パスワードが違います" }, { status: 401 });
  }
  fails.delete(key);
  const res = NextResponse.json({ ok: true });
  const https = (req.headers.get("x-forwarded-proto") || new URL(req.url).protocol.replace(":", "")) === "https";
  res.cookies.set(SESSION_COOKIE, await createSessionToken(), {
    httpOnly: true,
    secure: https,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  return res;
}
