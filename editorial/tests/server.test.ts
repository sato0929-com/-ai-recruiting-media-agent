import { test } from "node:test";
import assert from "node:assert/strict";
import { applyOpToState, initialState } from "../src/lib/store/state";
import type { Draft } from "../src/lib/types";

test("ログイン: 正しいパスワードだけ通り、署名・期限切れのセッションは拒否", async () => {
  process.env.EDITORIAL_PASSWORD = "correct horse";
  process.env.EDITORIAL_SESSION_SECRET = "s".repeat(32);
  const auth = await import("../src/lib/auth");
  assert.equal(await auth.checkPassword("correct horse"), true);
  assert.equal(await auth.checkPassword("wrong"), false);
  const now = 1_800_000_000;
  const token = await auth.createSessionToken(now);
  assert.equal(await auth.verifySessionToken(token, now + 10), true);
  assert.equal(await auth.verifySessionToken(token, now + auth.SESSION_MAX_AGE + 1), false);
  const [exp, sig] = token.split(".");
  assert.equal(await auth.verifySessionToken(`${Number(exp) + 999}.${sig}`, now), false);
  assert.equal(await auth.verifySessionToken(undefined, now), false);
  process.env.EDITORIAL_SESSION_SECRET = "t".repeat(32);
  assert.equal(await auth.verifySessionToken(token, now + 10), false, "秘密鍵を変えると既存のセッションは無効");
});

test("保存データ: 初期テーマ・下書きの追加/更新/削除", () => {
  let s = initialState();
  assert.deepEqual(s.themes.map((t) => t.label), ["採用市場", "飲食店の人手不足", "内定辞退"]);
  const draft = { id: "d1", body: "a" } as unknown as Draft;
  s = applyOpToState(s, { op: "upsertDraft", draft }, "2026-12-01T00:00:00.000Z");
  s = applyOpToState(s, { op: "upsertDraft", draft: { ...draft, body: "b" } }, "2026-12-01T01:00:00.000Z");
  assert.equal(s.drafts.length, 1);
  assert.equal(s.drafts[0].body, "b");
  assert.equal(s.drafts[0].updatedAt, "2026-12-01T01:00:00.000Z");
  s = applyOpToState(s, { op: "removeDraft", id: "d1" });
  assert.equal(s.drafts.length, 0);
  assert.equal(s.version, 4);
});
