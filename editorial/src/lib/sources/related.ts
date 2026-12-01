// 関連ワードの初期候補。テーマ名(または検索語に含まれる語)から引く。
// 画面で追加・削除でき、保存テーマならテーマごとに保存される。サーバー/クライアント共通。

const DICTIONARY: { match: RegExp; related: string[] }[] = [
  // 社名・サービス名は英語/カタカナの表記ゆれを関連ワードで補う
  { match: /indeed|インディード/i, related: ["インディード", "Indeed 求人", "Indeed Hiring Lab", "求人検索エンジン"] },
  { match: /リクルート|recruit/i, related: ["リクルートHD", "リクナビ", "タウンワーク", "Indeed"] },
  { match: /マイナビ|mynavi/i, related: ["マイナビ 調査", "マイナビ転職", "マイナビバイト"] },
  { match: /ビズリーチ|bizreach/i, related: ["BizReach", "ビジョナル", "ダイレクトリクルーティング"] },
  { match: /doda|デューダ/i, related: ["doda 転職", "パーソルキャリア", "転職求人倍率"] },
  { match: /linkedin|リンクトイン/i, related: ["リンクトイン", "LinkedIn 採用"] },
  { match: /タウンワーク|バイトル|アルバイト求人/, related: ["タウンワーク", "バイトル", "アルバイト 時給"] },
  { match: /採用市場|採用動向/, related: ["有効求人倍率", "中途採用", "採用難", "人材獲得競争", "転職市場"] },
  { match: /内定辞退|内定/, related: ["内定承諾", "内定者フォロー", "新卒採用", "辞退率", "入社前研修"] },
  { match: /飲食.*人手不足|人手不足.*飲食/, related: ["外食 人手不足", "飲食 アルバイト", "飲食店 採用", "外食産業 人材", "飲食店 時短営業"] },
  { match: /人手不足/, related: ["人材不足", "求人倍率", "採用難", "省人化"] },
  { match: /生成AI|生成ＡＩ|ChatGPT|Claude/i, related: ["AI活用 中小企業", "生成AI 業務効率化", "生成AI 導入", "AIエージェント", "AI 人材"] },
  { match: /店舗経営|店舗運営/, related: ["店長 業務", "店舗 人手不足", "小売 省人化", "多店舗経営"] },
  { match: /転職/, related: ["転職市場", "中途採用", "転職 賃金", "転職サービス", "リスキリング"] },
  { match: /採用/, related: ["中途採用", "新卒採用", "採用難", "求人"] },
  { match: /離職|定着/, related: ["離職率", "早期離職", "定着率", "エンゲージメント"] },
  { match: /賃上げ|給与|最低賃金/, related: ["最低賃金", "賃上げ 中小企業", "初任給"] },
];

export const MAX_RELATED = 6;

export function suggestRelated(query: string): string[] {
  const q = query.normalize("NFKC").trim();
  const hit = DICTIONARY.find((d) => d.match.test(q));
  return hit ? hit.related.filter((r) => r !== q).slice(0, MAX_RELATED) : [];
}

export function cleanRelated(words: string[], query: string): string[] {
  const seen = new Set<string>([query.trim()]);
  const out: string[] = [];
  for (const w of words) {
    const t = w.trim().slice(0, 40);
    if (!t || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
    if (out.length >= MAX_RELATED) break;
  }
  return out;
}
