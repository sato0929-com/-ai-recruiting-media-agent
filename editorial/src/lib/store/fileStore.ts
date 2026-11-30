// 保存テーマ・保存した候補・下書きをJSONファイル1つに保存する。
// ローカル運用(代表1人)を前提にした最小構成。書き込みは直列化し、一時ファイル経由で置き換える。
// 将来DB等に移す場合は、この loadState / applyOp を差し替える。
import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { dataFile } from "../config";
import type { AppState, StateOp } from "../types";

export const DEFAULT_THEMES = ["採用市場", "飲食店の人手不足", "内定辞退"];

function initialState(): AppState {
  return {
    themes: DEFAULT_THEMES.map((label, i) => ({ id: `t_default_${i}`, label })),
    saved: [],
    drafts: [],
    version: 1,
  };
}

let queue: Promise<unknown> = Promise.resolve();

function serialize<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

async function readRaw(): Promise<AppState> {
  try {
    const text = await fs.readFile(dataFile(), "utf8");
    const parsed = JSON.parse(text) as Partial<AppState>;
    return {
      themes: parsed.themes ?? initialState().themes,
      saved: parsed.saved ?? [],
      drafts: parsed.drafts ?? [],
      version: parsed.version ?? 1,
    };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return initialState();
    throw e;
  }
}

async function writeRaw(state: AppState): Promise<void> {
  const file = dataFile();
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(state, null, 2), "utf8");
  await fs.rename(tmp, file);
}

export function loadState(): Promise<AppState> {
  return serialize(readRaw);
}

export function applyOp(op: StateOp): Promise<AppState> {
  return serialize(async () => {
    const s = await readRaw();
    switch (op.op) {
      case "setThemes":
        s.themes = op.themes
          .filter((t) => t.label.trim())
          .map((t) => ({ id: t.id, label: t.label.trim().slice(0, 40) }));
        break;
      case "saveCandidate": {
        const now = new Date().toISOString();
        const existing = s.saved.find((c) => c.id === op.candidate.id);
        if (existing) {
          existing.matchedQueries = [...new Set([...existing.matchedQueries, ...op.candidate.matchedQueries])];
        } else {
          s.saved.unshift({ ...op.candidate, savedAt: now });
        }
        break;
      }
      case "unsaveCandidate":
        s.saved = s.saved.filter((c) => c.id !== op.id);
        break;
      case "upsertDraft": {
        const i = s.drafts.findIndex((d) => d.id === op.draft.id);
        const draft = { ...op.draft, updatedAt: new Date().toISOString() };
        if (i >= 0) s.drafts[i] = draft;
        else s.drafts.push(draft);
        break;
      }
      case "removeDraft":
        s.drafts = s.drafts.filter((d) => d.id !== op.id);
        break;
    }
    s.version += 1;
    await writeRaw(s);
    return s;
  });
}
