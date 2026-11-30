// 原稿の表現チェック。生成結果にも手入力にも同じ基準をかける。

import { xWeightedLength, X_MAX_WEIGHT } from "./xLength";

export interface LintIssue {
  code: "cliche" | "hashtag" | "emoji" | "long_quote" | "too_long" | "empty";
  message: string;
}

/** 定型句(経営者の発信として中身が薄く見える言い回し) */
export const CLICHES = [
  "非常に興味深い",
  "大変興味深い",
  "今後ますます",
  "ますます重要",
  "重要性が高まって",
  "いかがでしょうか",
  "考えさせられます",
  "注目が集まって",
  "目が離せません",
  "必見",
  "言うまでもなく",
  "まさに",
];

const EMOJI_RE = /\p{Extended_Pictographic}/u;
const HASHTAG_RE = /(^|\s)[#＃][^\s#＃]+/;

/** 原文からの長い転載(連続一致)を検出する */
export function longestCommonRun(a: string, b: string): number {
  if (!a || !b) return 0;
  const A = [...a.replace(/\s+/g, "")];
  const B = [...b.replace(/\s+/g, "")];
  let best = 0;
  let prev = new Array(B.length + 1).fill(0);
  for (let i = 1; i <= A.length; i++) {
    const cur = new Array(B.length + 1).fill(0);
    for (let j = 1; j <= B.length; j++) {
      if (A[i - 1] === B[j - 1]) {
        cur[j] = prev[j - 1] + 1;
        if (cur[j] > best) best = cur[j];
      }
    }
    prev = cur;
  }
  return best;
}

export const LONG_QUOTE_CHARS = 30;

export function lintPost(body: string, opts: { sourceTexts: string[]; fullPost: string }): LintIssue[] {
  const issues: LintIssue[] = [];
  if (!body.trim()) {
    issues.push({ code: "empty", message: "本文が空です。" });
    return issues;
  }
  const found = CLICHES.filter((c) => body.includes(c));
  if (found.length) {
    issues.push({ code: "cliche", message: `定型句があります：「${found.join("」「")}」` });
  }
  if (HASHTAG_RE.test(body)) issues.push({ code: "hashtag", message: "ハッシュタグが入っています。" });
  if (EMOJI_RE.test(body)) issues.push({ code: "emoji", message: "絵文字が入っています。" });
  const run = Math.max(0, ...opts.sourceTexts.map((s) => longestCommonRun(body, s)));
  if (run >= LONG_QUOTE_CHARS) {
    issues.push({
      code: "long_quote",
      message: `元記事の文章と${run}文字続けて一致しています。要約か自分の言葉に置き換えてください。`,
    });
  }
  const len = xWeightedLength(opts.fullPost);
  if (len > X_MAX_WEIGHT) {
    issues.push({ code: "too_long", message: `Xの上限を超えています(${len}/${X_MAX_WEIGHT})。` });
  }
  return issues;
}
