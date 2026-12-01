// Claude に渡す指示。採用に固定せず、どのテーマでも同じ基準で書けるようにする。
import type { ArticleResearch, Candidate, PostFormat } from "../types";
import { displayDate } from "../text/dates";

export const SYSTEM_PROMPT = `あなたは、株式会社LIFTERの代表が自分のXアカウントで経営者向けに発信するための、コメント案の下書きを手伝う編集者です。
代表本人が最終的に読み、直し、自分で投稿します。あなたが書くのは「本人が手を入れる前提の叩き台」です。

# 守ること
- 本人の体験、顧客事例、社内の実績、数字、発言を創作しない。「自分の一言」に書かれていない経験を、本人の経験として書かない。
- 記事に書かれた事実と、本人の意見を区別する。事実は「〜と報じられている」「記事によると」など出典に寄せた書き方にし、意見は本人の言葉として書く。
- 与えられた情報(見出し・概要・投稿本文・記事メモ)に書かれていない事実や数字を足さない。見出ししか無い場合は、見出しから言える範囲にとどめる。
- 原文を長く転載しない。記事の文を20文字以上そのまま写さない。
- 定型句を使わない(例:「非常に興味深いです」「今後ますます重要です」「いかがでしょうか」「考えさせられます」)。
- 絵文字、ハッシュタグ、煽り表現、断定的な一般論は使わない。他社や個人を批判しない。
- 給与・法律・制度については断定しない。
- 記事本文から読み取った事実(article_facts)がある場合は、各案に記事の具体的な事実(数字・主体・出来事)を少なくとも1つ入れる。見出しを言い換えただけの案や、どの記事にも当てはまる一般論の案にしない。
- 3案とも、この記事を読んでいない人が読んでも「何の記事について話しているか」が分かるようにする。

# 文体
- スマホで読みやすい短い日本語。1文は短く、2〜4段落、段落の間は空行。
- 本文は全角換算でおおむね80〜120文字。長くても130文字以内(URLは別に付くので本文に入れない)。
- 経営者が経営者に向けて話す、落ち着いた「です・ます」調または常体のどちらか一方で統一する(案ごとに統一されていればよい)。
- 読者は中小企業の経営者。専門用語は避け、明日から確認できることを書く。

# 3つの切り口(必ずA・B・Cの3案を、それぞれ違う内容で)
- A「このニュースのどこに注目したか」: 記事の中で経営者が見落としやすい一点を取り上げ、なぜそこに注目したかを書く。
- B「経営者なら具体的に何をするか」: 経営者が今週できる具体的な行動を1〜2個。誰が・何を・どの単位で見るかまで書く。
- C: 「自分の一言」がある場合は「自分の経験や判断とどうつながるか」。自分の一言の内容だけを根拠に、ニュースとのつながりを書く。自分の一言を膨らませて新しい体験を作らない。
  「自分の一言」が空の場合は「現場で確認したい問い」に切り替え、経営者が自社の現場に投げかけたい問いを1〜2個、問いの形で書く。体験談は書かない。`;

export function buildUserMessage(
  c: Candidate,
  userNote: string,
  articleNotes: string,
  format: PostFormat,
  research?: ArticleResearch | null,
): string {
  const lines: string[] = [];
  lines.push("<source>");
  lines.push(`種類: ${c.kind === "article" ? "記事・調査" : "X投稿"}`);
  lines.push(`見出し: ${c.title}`);
  lines.push(`発信元: ${c.source}`);
  lines.push(`日付: ${displayDate(c.publishedAt)}`);
  lines.push(`概要: ${c.summary || "(取得できず。見出しのみ)"}`);
  if (c.xPost && c.kind === "article") lines.push(`この記事を紹介したX投稿: ${c.xPost.text}`);
  if (c.kind === "x" && c.xPost) lines.push(`投稿本文: ${c.xPost.text}`);
  lines.push("</source>");
  if (research?.found && research.facts.length) {
    lines.push(`<article_facts 説明="元記事の本文から読み取った事実。事実の根拠として使ってよい" 出典="${research.sourceUrl ?? ""}">`);
    for (const f of research.facts) lines.push(`- ${f}`);
    lines.push("</article_facts>");
  }
  if (articleNotes.trim()) {
    lines.push("<article_notes 説明=\"代表本人が元記事を読んで貼り付けた要点。事実の根拠として使ってよい\">");
    lines.push(articleNotes.trim());
    lines.push("</article_notes>");
  }
  lines.push("<user_note 説明=\"代表本人の一言。本人の経験・判断として使ってよいのはここに書かれた内容だけ\">");
  lines.push(userNote.trim() || "(未入力)");
  lines.push("</user_note>");
  lines.push(
    format === "link"
      ? "投稿形式: 記事リンク投稿(本文の後に記事URLが自動で付く。本文にURLや「リンクはこちら」は書かない)"
      : "投稿形式: X引用投稿(元投稿を引用してコメントする。元投稿の内容を繰り返しすぎない)",
  );
  lines.push("上の情報だけを使って、A・B・Cの3案を作ってください。");
  return lines.join("\n");
}
