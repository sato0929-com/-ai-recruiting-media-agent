// Claude 未接続時のデモ生成(テンプレート)。画面では必ず「デモ生成」と表示する。
// 本人の体験・数字は作らず、C案は「自分の一言」をそのまま使うか、問いに切り替える。
import type { Angle, Candidate, Variant } from "../types";
import { stripSourceSuffix, truncate } from "../text/normalize";
import { angleLabel } from "./shared";

interface Frame {
  test: RegExp;
  focus: string;
  why: string;
  actions: [string, string];
  connect: string;
  questions: [string, string];
}

const FRAMES: Frame[] = [
  {
    test: /内定|辞退|新卒|入社/,
    focus: "内定を出してから入社までの過ごし方",
    why: "この期間の接点の設計は、経営者が決められることです。",
    actions: ["内定者一人ひとりに、次に会う日を決めて伝える。", "配属予定の現場社員と話す場を、内定から2週間以内に用意する。"],
    connect: "内定を出した瞬間から入社までを、こちらが段取りする時間だと考えている点です。",
    questions: ["内定を出してから入社まで、こちらから連絡した回数は何回か。", "内定者は、一緒に働く人の顔を何人思い浮かべられるか。"],
  },
  {
    test: /採用|求人|応募|面接|人材|中途|人事/,
    focus: "応募から内定までの進め方",
    why: "求人を増やす前に、社内で止まっている時間を見直す余地があると考えます。",
    actions: ["直近の応募者について、応募から初回面接までの日数を数える。", "面接日程の候補を、応募当日に3つ出せる体制にする。"],
    connect: "採用の打ち手は、まず社内のスピードから見直すべきだという考えです。",
    questions: ["応募から内定までで、一番長く止まっている工程はどこか。", "応募者に最初の返信をしているのは誰で、何時間後か。"],
  },
  {
    test: /飲食|外食|アルバイト|シフト|人手不足/,
    focus: "人手不足が営業そのものに与える影響",
    why: "閉めた時間帯の損失を数字で見ると、打ち手の優先順位が変わります。",
    actions: ["人が足りずに閉めた時間帯を、曜日ごとに書き出す。", "週1日・短時間でも入れる枠を、求人に明記する。"],
    connect: "人手不足は、採用だけでなく営業の組み立て方の問題でもあるという点です。",
    questions: ["人が足りずに断った予約や閉めた時間は、先月どれくらいあったか。", "今のスタッフが「あと少しなら入れる」と言える条件は何か。"],
  },
  {
    test: /AI|ＡＩ|生成|ChatGPT|Claude|自動化|DX/i,
    focus: "どの業務から使い始めるか",
    why: "最初の用途を、人が確認しやすい業務にすれば、現場の抵抗も小さくできます。",
    actions: ["社内で毎週発生する文書作成を3つ書き出し、1つだけ試す。", "入力してはいけない情報を先に一枚にまとめて共有する。"],
    connect: "AIで浮いた時間の使い道を、先に決めてから導入するという判断です。",
    questions: ["毎週、同じ形式で作っている文書はいくつあるか。", "AIの出力を最後に確認する人は、誰と決めているか。"],
  },
  {
    test: /店舗|店長|小売|売場|経営/,
    focus: "現場の責任者の時間の使い方",
    why: "店長の時間は、育成や売上に直結します。",
    actions: ["店長の1週間の業務を、30分単位で書き出してもらう。", "本部や経営者が引き取れる事務作業を1つ決める。"],
    connect: "現場の責任者の時間を空けることが、経営者の仕事だという考えです。",
    questions: ["店長が先週、売場とスタッフに使えた時間はどれくらいか。", "店長でなくてもできる作業は、何が残っているか。"],
  },
];

const GENERIC: Frame = {
  test: /.*/,
  focus: "このテーマを自社の現場に置き換えたときに何が起きるか",
  why: "大きな方針より、今週の段取りで変えられることがあると考えます。",
  actions: ["このテーマに関わる業務の担当者と、15分だけ現状を確認する。", "数字で追える指標を1つ決めて、来週もう一度見る。"],
  connect: "まず現場の実態を確かめてから判断する、という考えです。",
  questions: ["このテーマで、現場が一番困っていることは何か。", "それは、どの数字を見れば確かめられるか。"],
};

export function generateDemo(candidate: Candidate, userNote: string): Variant[] {
  // 検索語 → 見出し → 概要 の順に判定(概要の一語に引っ張られないように)
  const layers = [candidate.matchedQueries.join(" "), candidate.title, candidate.summary];
  const f = layers.map((text) => FRAMES.find((fr) => text && fr.test.test(text))).find(Boolean) ?? GENERIC;
  const headline = truncate(stripSourceSuffix(candidate.title), 40);
  const lead = candidate.kind === "article" ? `「${headline}」という記事。` : `「${headline}」という投稿。`;
  const note = userNote.trim();
  const hasNote = note.length > 0;

  const bodies: Record<Angle, string> = {
    A: `${lead}\n\n注目したのは、${f.focus}です。\n${f.why}`,
    B: `${lead}\n\n経営者として今週やるなら、\n${f.actions[0]}\n${f.actions[1]}`,
    C: hasNote
      ? `${truncate(note, 70)}\n\nこの記事と重なるのは、${f.connect}`
      : `${lead}\n\n自社の現場に聞いてみたいこと。\n・${f.questions[0]}\n・${f.questions[1]}`,
  };
  const stamp = Date.now().toString(36);
  return (["A", "B", "C"] as Angle[]).map((a) => ({
    id: `v_demo_${stamp}_${a}`,
    angle: a,
    label: angleLabel(a, hasNote),
    body: bodies[a],
  }));
}
