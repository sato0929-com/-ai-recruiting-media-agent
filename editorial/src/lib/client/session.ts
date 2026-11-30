"use client";

// ブラウザ内の一時保存。
// - 検索状態(検索語・絞り込み・結果・スクロール位置)は sessionStorage(タブ内で「戻る」ときに復元)
// - 候補の受け渡し(探す→書く)は sessionStorage
// - 書きかけの原稿のバックアップは localStorage(保存失敗や再読み込みでも消えないように)
import type { Candidate, SearchResponse } from "../types";

function safeGet(storage: "local" | "session", key: string): string | null {
  try {
    return (storage === "local" ? window.localStorage : window.sessionStorage).getItem(key);
  } catch {
    return null;
  }
}
function safeSet(storage: "local" | "session", key: string, value: string | null) {
  try {
    const s = storage === "local" ? window.localStorage : window.sessionStorage;
    if (value === null) s.removeItem(key);
    else s.setItem(key, value);
  } catch {
    /* 容量超過やプライベートモードでは保存しない */
  }
}

export type Filter = "all" | "article" | "x";

export interface SearchSnapshot {
  query: string;
  mode: "live" | "demo";
  filter: Filter;
  result: SearchResponse | null;
  scrollY: number;
}

const SEARCH_KEY = "editorial:search";

export function loadSearchSnapshot(): SearchSnapshot | null {
  const raw = safeGet("session", SEARCH_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SearchSnapshot;
  } catch {
    return null;
  }
}

export function saveSearchSnapshot(s: SearchSnapshot) {
  safeSet("session", SEARCH_KEY, JSON.stringify(s));
}

const CAND_KEY = "editorial:candidates";

export function rememberCandidates(items: Candidate[]) {
  const raw = safeGet("session", CAND_KEY);
  let map: Record<string, Candidate> = {};
  try {
    map = raw ? (JSON.parse(raw) as Record<string, Candidate>) : {};
  } catch {
    map = {};
  }
  for (const c of items) map[c.id] = c;
  const entries = Object.entries(map).slice(-200);
  safeSet("session", CAND_KEY, JSON.stringify(Object.fromEntries(entries)));
}

export function recallCandidate(id: string): Candidate | null {
  const raw = safeGet("session", CAND_KEY);
  if (!raw) return null;
  try {
    return (JSON.parse(raw) as Record<string, Candidate>)[id] ?? null;
  } catch {
    return null;
  }
}

export function loadBackup<T>(key: string): T | null {
  const raw = safeGet("local", `editorial:compose:${key}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function saveBackup(key: string, value: unknown) {
  safeSet("local", `editorial:compose:${key}`, JSON.stringify(value));
}

export function clearBackup(key: string) {
  safeSet("local", `editorial:compose:${key}`, null);
}

export function loadPref(key: string): string | null {
  return safeGet("local", `editorial:pref:${key}`);
}
export function savePref(key: string, value: string) {
  safeSet("local", `editorial:pref:${key}`, value);
}
