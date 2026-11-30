// デモ用サンプル。実在の媒体・人物・調査を装わないよう、媒体名は「サンプル」と明記し、
// 具体的な数値は載せない。画面では必ず「デモ」バッジ付きで表示する。
import type { Candidate } from "../types";
import { candidateIdFor, matchesAllTerms, queryTerms } from "../text/normalize";

interface DemoSeed {
  tags: string[];
  kind: "article" | "x";
  title: string;
  summary: string;
  source: string;
  daysAgo: number;
  /** 記事を紹介したX投稿(デモ) */
  post?: { handle: string; name: string; text: string };
}

const SEEDS: DemoSeed[] = [
  // 採用市場
  {
    tags: ["採用", "採用市場", "求人", "人材"],
    kind: "article",
    title: "中途採用、応募から内定までの期間短縮が課題に　中小企業の対応に差",
    summary:
      "サンプル記事。応募から内定までの日数が長い企業ほど、選考途中の辞退が増える傾向があると報じる内容。面接日程の調整と社内決裁の遅さが主な要因として挙げられている。",
    source: "サンプル経済新聞(デモ)",
    daysAgo: 1,
    post: {
      handle: "demo_hr_watch",
      name: "人事ウォッチ(デモ)",
      text: "中途採用の選考スピードの記事。応募から内定までの期間短縮が課題に　中小企業の対応に差、という内容。日程調整の遅さはどこも同じ悩みですね。",
    },
  },
  {
    tags: ["採用", "採用市場", "求人", "人材"],
    kind: "article",
    title: "求人票の「仕事内容」欄、具体的な一日の流れを書く企業が増加",
    summary:
      "サンプル記事。求人票に一日の業務の流れや入社後3か月の過ごし方を書く企業が増えているという内容。応募者が働く姿を想像しやすくなることが狙いとされる。",
    source: "サンプル人材ジャーナル(デモ)",
    daysAgo: 3,
  },
  {
    tags: ["採用", "採用市場", "人材"],
    kind: "x",
    title: "地方の採用は「知ってもらう」前に「思い出してもらう」設計が要る",
    summary:
      "サンプル投稿。地方の中小企業の採用では、求人を出す前から地域で名前を覚えてもらう接点づくりが効く、という人事担当者の意見。",
    source: "地方採用ラボ(デモ)",
    daysAgo: 2,
  },
  // 飲食店の人手不足
  {
    tags: ["飲食", "飲食店", "人手不足", "店舗", "アルバイト"],
    kind: "article",
    title: "飲食店の人手不足、営業時間の短縮で対応する店舗が広がる",
    summary:
      "サンプル記事。人手が確保できず、ランチやディナーの一部時間帯を閉める飲食店が増えているという内容。売上機会の損失と、残ったスタッフの負担増が指摘されている。",
    source: "サンプル外食ニュース(デモ)",
    daysAgo: 1,
    post: {
      handle: "demo_food_biz",
      name: "外食経営メモ(デモ)",
      text: "飲食店の人手不足、営業時間の短縮で対応する店舗が広がる、という記事。閉めた時間帯の損失をどう見積もるかが経営判断の分かれ目だと思う。",
    },
  },
  {
    tags: ["飲食", "飲食店", "人手不足", "アルバイト"],
    kind: "article",
    title: "アルバイト応募者の多くが「シフトの柔軟さ」を重視　時給より優先する声も",
    summary:
      "サンプル調査記事。飲食店でのアルバイト先選びで、時給と並んで週1日・短時間から働けるかを重視する応募者が多いという内容。",
    source: "サンプル調査レポート(デモ)",
    daysAgo: 4,
  },
  // 内定辞退
  {
    tags: ["内定辞退", "内定", "新卒", "採用"],
    kind: "article",
    title: "新卒の内定辞退、理由の上位に「入社後のイメージが持てない」",
    summary:
      "サンプル記事。内定辞退の理由として、配属先や働く人の様子が見えないことを挙げる学生が多いという内容。内定後の接点の少なさが課題とされる。",
    source: "サンプル教育新聞(デモ)",
    daysAgo: 2,
    post: {
      handle: "demo_shinsotsu",
      name: "新卒採用ノート(デモ)",
      text: "新卒の内定辞退、理由の上位に「入社後のイメージが持てない」。内定を出したあとの1か月の過ごし方で決まる気がします。",
    },
  },
  {
    tags: ["内定辞退", "内定", "採用"],
    kind: "x",
    title: "内定承諾の決め手は「最後に会った社員の印象」だったという声",
    summary: "サンプル投稿。内定承諾を決めた理由として、最終面接後に会った現場社員の話を挙げる若手の声を紹介。",
    source: "キャリア相談室(デモ)",
    daysAgo: 1,
  },
  // 生成AI
  {
    tags: ["生成ai", "ai", "生成", "chatgpt", "claude", "業務効率"],
    kind: "article",
    title: "中小企業の生成AI活用、「議事録」「求人票の下書き」から始める例が多数",
    summary:
      "サンプル記事。生成AIを導入した中小企業では、議事録作成や求人票・社内文書の下書きなど、確認しやすい業務から使い始める例が多いという内容。",
    source: "サンプルITビジネス(デモ)",
    daysAgo: 1,
    post: {
      handle: "demo_ai_smb",
      name: "中小企業DX便り(デモ)",
      text: "中小企業の生成AI活用、「議事録」「求人票の下書き」から始める例が多数、という記事。最初は人が必ず確認できる業務から、が現実的。",
    },
  },
  {
    tags: ["生成ai", "ai", "生成", "ガイドライン"],
    kind: "article",
    title: "社内の生成AI利用ルール、「入力してはいけない情報」の明文化が先行",
    summary:
      "サンプル記事。生成AIの社内ルールを作る企業では、顧客情報や個人情報など入力禁止の情報を先に決め、活用例は後から追加していく進め方が多いという内容。",
    source: "サンプル法務ニュース(デモ)",
    daysAgo: 5,
  },
  {
    tags: ["生成ai", "ai", "生成"],
    kind: "x",
    title: "AIで浮いた時間を何に使うか、先に決めておかないと結局埋まる",
    summary: "サンプル投稿。生成AIで作業時間を減らしても、使い道を決めておかないと別の雑務で埋まってしまうという経営者の意見。",
    source: "経営者のメモ帳(デモ)",
    daysAgo: 2,
  },
  // 店舗経営
  {
    tags: ["店舗", "店舗経営", "小売", "店長"],
    kind: "article",
    title: "店長の業務、売場より「事務作業」に時間を取られる実態",
    summary:
      "サンプル記事。店舗の店長が、シフト作成や発注・報告書などの事務作業に多くの時間を使い、接客やスタッフ育成に時間を割けていないという内容。",
    source: "サンプル流通新聞(デモ)",
    daysAgo: 2,
  },
];

const DAY = 24 * 60 * 60 * 1000;

function toCandidate(seed: DemoSeed, i: number, query: string): Candidate {
  const now = Date.now();
  const published = new Date(now - seed.daysAgo * DAY).toISOString();
  if (seed.kind === "x") {
    const url = `https://example.com/demo/x/${i}`;
    return {
      id: candidateIdFor(url),
      kind: "x",
      title: seed.title,
      source: seed.source,
      publishedAt: published,
      summary: seed.summary,
      url,
      xPost: { id: `demo${i}`, url, authorName: seed.source, authorHandle: `demo_${i}`, text: seed.summary, createdAt: published },
      provider: "demo",
      contentLevel: "post",
      isDemo: true,
      matchedQueries: [query],
    };
  }
  const url = `https://example.com/demo/articles/${i}`;
  const postUrl = `https://example.com/demo/x/post-${i}`;
  return {
    id: candidateIdFor(url),
    kind: "article",
    title: seed.title,
    source: seed.source,
    publishedAt: published,
    summary: seed.summary,
    url,
    xPost: seed.post
      ? {
          id: `demo-post-${i}`,
          url: postUrl,
          authorName: seed.post.name,
          authorHandle: seed.post.handle,
          text: seed.post.text,
          createdAt: new Date(now - (seed.daysAgo - 0.5) * DAY).toISOString(),
        }
      : undefined,
    provider: "demo",
    contentLevel: "summary",
    isDemo: true,
    matchedQueries: [query],
  };
}

export function searchDemo(query: string): Candidate[] {
  const terms = queryTerms(query);
  const q = query.normalize("NFKC").toLowerCase();
  const hits = SEEDS.map((s, i) => ({ s, i })).filter(({ s }) => {
    const hay = `${s.tags.join(" ")} ${s.title} ${s.summary}`;
    return s.tags.some((t) => q.includes(t)) || matchesAllTerms(hay, terms);
  });
  if (hits.length > 0) return hits.map(({ s, i }) => toCandidate(s, i, query));
  // サンプルにないテーマは、テーマ名入りの汎用サンプルを返す(内容は明示的に仮置き)
  const generic: DemoSeed[] = [
    {
      tags: [],
      kind: "article",
      title: `「${query}」をめぐる中小企業の取り組み(サンプル記事)`,
      summary: `デモ用の仮の記事です。「${query}」について、中小企業が小さく試しながら進めている事例を紹介する内容、という想定のサンプルです。`,
      source: "サンプル総合ニュース(デモ)",
      daysAgo: 1,
    },
    {
      tags: [],
      kind: "x",
      title: `「${query}」は現場の声を先に聞くべきという意見(サンプル投稿)`,
      summary: `デモ用の仮の投稿です。「${query}」について、施策を決める前に現場の困りごとを聞くべきだという意見、という想定のサンプルです。`,
      source: "サンプル投稿者(デモ)",
      daysAgo: 2,
    },
  ];
  return generic.map((s, i) => toCandidate(s, 1000 + Math.abs(hashCode(query)) % 1000 + i, query));
}

function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}
