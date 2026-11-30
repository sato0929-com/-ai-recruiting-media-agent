// Xの文字数カウント(twitter-text の重み付けルールに準拠した簡易実装)。
// 日本語などの全角文字は2、半角英数などは1、URLは長さに関係なく23としてカウントし、上限は280。

export const X_MAX_WEIGHT = 280;
export const X_URL_WEIGHT = 23;

const URL_RE = /https?:\/\/[^\s]+/g;

function charWeight(cp: number): number {
  if (
    (cp >= 0x0000 && cp <= 0x10ff) ||
    (cp >= 0x2000 && cp <= 0x200d) ||
    (cp >= 0x2010 && cp <= 0x201f) ||
    (cp >= 0x2032 && cp <= 0x2037)
  ) {
    return 1;
  }
  return 2;
}

export function xWeightedLength(text: string): number {
  let total = 0;
  const withoutUrls = text.replace(URL_RE, () => {
    total += X_URL_WEIGHT;
    return "";
  });
  for (const ch of withoutUrls.normalize("NFC")) {
    total += charWeight(ch.codePointAt(0) ?? 0);
  }
  return total;
}

/** 記事リンク投稿の完成形(本文+空行+URL) */
export function composeLinkPost(body: string, url: string): string {
  const b = body.trimEnd();
  if (!url) return b;
  return `${b}\n\n${url}`;
}
