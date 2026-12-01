// 簡易ログイン(代表1人用)。EDITORIAL_PASSWORD を設定したときだけ有効になる。
// セッションは「有効期限 + 署名(HMAC-SHA256)」をHttpOnlyクッキーに保存する。サーバー側に状態は持たない。
// proxy(リクエストの入口)とAPIの両方から使うため、Web Crypto のみで実装する。

export const SESSION_COOKIE = "editorial_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30日

export function authEnabled(): boolean {
  return !!process.env.EDITORIAL_PASSWORD;
}

function sessionSecret(): string {
  const s = process.env.EDITORIAL_SESSION_SECRET || process.env.EDITORIAL_PASSWORD || "";
  return `editorial-session:${s}`;
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

function equalConstantTime(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function createSessionToken(nowSec = Math.floor(Date.now() / 1000)): Promise<string> {
  const exp = String(nowSec + SESSION_MAX_AGE);
  return `${exp}.${await hmacHex(sessionSecret(), exp)}`;
}

export async function verifySessionToken(token: string | undefined, nowSec = Math.floor(Date.now() / 1000)): Promise<boolean> {
  if (!token) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < nowSec) return false;
  return equalConstantTime(sig, await hmacHex(sessionSecret(), exp));
}

/** パスワード照合(長さや内容で応答時間が変わらないよう、双方をHMACしてから比較) */
export async function checkPassword(input: string): Promise<boolean> {
  const expected = process.env.EDITORIAL_PASSWORD;
  if (!expected) return false;
  const key = "editorial-password-check";
  return equalConstantTime(await hmacHex(key, input), await hmacHex(key, expected));
}
