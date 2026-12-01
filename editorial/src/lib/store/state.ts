// 保存データの初期値と、操作の適用(保存先に依存しない純粋な処理)。
import type { AppState, StateOp } from "../types";
import { suggestRelated } from "../sources/related";

export const DEFAULT_THEMES = ["採用市場", "飲食店の人手不足", "内定辞退"];

export function initialState(): AppState {
  return {
    themes: DEFAULT_THEMES.map((label, i) => ({ id: `t_default_${i}`, label, related: suggestRelated(label) })),
    saved: [],
    drafts: [],
    version: 1,
  };
}

export function normalizeState(parsed: Partial<AppState>): AppState {
  return {
    themes: parsed.themes ?? initialState().themes,
    saved: parsed.saved ?? [],
    drafts: parsed.drafts ?? [],
    version: parsed.version ?? 1,
  };
}

export function applyOpToState(s: AppState, op: StateOp, now = new Date().toISOString()): AppState {
  switch (op.op) {
    case "setThemes":
      s.themes = op.themes
        .filter((t) => t.label.trim())
        .map((t) => ({
          id: t.id,
          label: t.label.trim().slice(0, 40),
          ...(t.related ? { related: t.related.map((r) => r.trim().slice(0, 40)).filter(Boolean).slice(0, 6) } : {}),
          ...(t.alerts ? { alerts: t.alerts.map((a) => a.trim()).filter((a) => a.startsWith("https://www.google.com/alerts/feeds/")).slice(0, 5) } : {}),
        }));
      break;
    case "saveCandidate": {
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
      const draft = { ...op.draft, updatedAt: now };
      if (i >= 0) s.drafts[i] = draft;
      else s.drafts.push(draft);
      break;
    }
    case "removeDraft":
      s.drafts = s.drafts.filter((d) => d.id !== op.id);
      break;
  }
  s.version += 1;
  return s;
}
