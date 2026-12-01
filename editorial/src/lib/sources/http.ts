import "server-only";
import { FETCH_TIMEOUT_MS, USER_AGENT } from "../config";

export class SourceError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
  }
}

export async function fetchText(url: string, init: RequestInit = {}): Promise<{ text: string; finalUrl: string; contentType: string }> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: { "User-Agent": USER_AGENT, Accept: "*/*", ...(init.headers || {}) },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: "no-store",
      redirect: "follow",
    });
  } catch (e) {
    console.warn(`[sources] fetch failed: ${new URL(url).host}`, e instanceof Error ? (e.cause ?? e.message) : e);
    const reason = e instanceof Error && e.name === "TimeoutError" ? "タイムアウト" : "接続できませんでした";
    throw new SourceError(reason);
  }
  if (!res.ok) {
    console.warn(`[sources] HTTP ${res.status}: ${new URL(url).host}`);
    if (res.status === 429 || res.status === 503) {
      throw new SourceError(`アクセスが多すぎるため一時的に制限されています(HTTP ${res.status})`, res.status);
    }
    throw new SourceError(`HTTP ${res.status}`, res.status);
  }
  return { text: await res.text(), finalUrl: res.url || url, contentType: res.headers.get("content-type") || "" };
}
