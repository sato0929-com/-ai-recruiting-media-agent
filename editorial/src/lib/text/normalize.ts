// URL・テキストの正規化(重複判定やID生成に使う)。サーバー/クライアント共通。

const TRACKING_PARAMS = [/^utm_/i, /^fbclid$/i, /^gclid$/i, /^ref$/i, /^ref_src$/i, /^s$/i, /^t$/i, /^oc$/i];

export function normalizeUrl(raw: string): string {
  try {
    const u = new URL(raw.trim());
    u.hash = "";
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, "").replace(/^mobile\./, "");
    if (u.hostname === "twitter.com") u.hostname = "x.com";
    for (const key of [...u.searchParams.keys()]) {
      if (TRACKING_PARAMS.some((re) => re.test(key))) u.searchParams.delete(key);
    }
    u.protocol = "https:";
    if (u.pathname.length > 1 && u.pathname.endsWith("/")) u.pathname = u.pathname.replace(/\/+$/, "");
    let s = u.toString();
    if (s.endsWith("/")) s = s.slice(0, -1);
    return s;
  } catch {
    return raw.trim();
  }
}

/** 文字列から短い安定ハッシュ(FNV-1a 32bit を2回) */
export function stableHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
  }
  return h1.toString(36) + h2.toString(36);
}

export function candidateIdFor(url: string): string {
  return "c_" + stableHash(normalizeUrl(url));
}

/** 見出しの比較用キー(記号・空白・媒体名サフィックスを除去) */
export function titleKey(title: string): string {
  return stripSourceSuffix(title)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s「」『』【】（）()［］\[\]〈〉《》"'“”‘’、。・,.!?！？:：;；\-—–―…|｜/／]/g, "");
}

/** Google ニュースの「見出し - 媒体名」形式から媒体名部分を除く */
export function stripSourceSuffix(title: string, source?: string): string {
  let t = title.trim();
  if (source && t.endsWith(` - ${source}`)) return t.slice(0, -(source.length + 3)).trim();
  const idx = t.lastIndexOf(" - ");
  if (idx > 8 && t.length - idx < 40) t = t.slice(0, idx).trim();
  return t;
}

export function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");
}

export function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

/** 検索語を絞り込み用の語に分ける。「飲食店の人手不足」→ ["飲食店","人手不足"] */
export function queryTerms(query: string): string[] {
  const parts = query
    .normalize("NFKC")
    .split(/[\s,、]+/)
    .flatMap((p) => (p.length >= 5 && p.includes("の") ? p.split("の") : [p]))
    .map((p) => p.trim().toLowerCase())
    .filter((p) => p.length >= 2);
  return [...new Set(parts)];
}

export function matchesAllTerms(text: string, terms: string[]): boolean {
  if (terms.length === 0) return false;
  const t = text.normalize("NFKC").toLowerCase();
  return terms.every((term) => t.includes(term));
}

export function truncate(s: string, max: number): string {
  const chars = [...s];
  return chars.length <= max ? s : chars.slice(0, max - 1).join("") + "…";
}
