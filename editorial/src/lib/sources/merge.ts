// 複数ソースの結果を1つのリストにまとめる。
// - 同じ記事(URLまたは見出しが一致)は1件にまとめ、該当した検索語を合算する
// - X投稿が記事を紹介していることが確認できた場合(URL一致、または投稿本文に記事見出しを含む)、
//   記事候補に xPost として紐づけ、X投稿単独の候補としては表示しない
import type { Candidate } from "../types";
import { normalizeUrl, titleKey } from "../text/normalize";

const MIN_TITLE_MATCH = 14;

function mergeInto(target: Candidate, other: Candidate) {
  target.matchedQueries = [...new Set([...target.matchedQueries, ...other.matchedQueries])];
  if (!target.summary && other.summary) {
    target.summary = other.summary;
    target.contentLevel = "summary";
  }
  if (!target.publishedAt && other.publishedAt) target.publishedAt = other.publishedAt;
}

export function mergeCandidates(lists: Candidate[][]): Candidate[] {
  const articles: Candidate[] = [];
  const posts: Candidate[] = [];
  const byUrl = new Map<string, Candidate>();
  const byTitle = new Map<string, Candidate>();

  // 要点を持つソースを先に処理し、代表として残りやすくする
  const all = lists.flat().sort((a, b) => Number(!!b.summary) - Number(!!a.summary));

  for (const c of all) {
    if (c.kind === "x") {
      posts.push(c);
      continue;
    }
    const u = normalizeUrl(c.url);
    const tk = titleKey(c.title);
    const dup = byUrl.get(u) ?? (tk.length >= 8 ? byTitle.get(tk) : undefined);
    if (dup) {
      mergeInto(dup, c);
      continue;
    }
    const copy = { ...c, matchedQueries: [...c.matchedQueries] };
    articles.push(copy);
    byUrl.set(u, copy);
    if (tk.length >= 8) byTitle.set(tk, copy);
  }

  const seenPosts = new Set<string>();
  const standalonePosts: Candidate[] = [];
  for (const p of posts) {
    if (seenPosts.has(p.id)) continue;
    seenPosts.add(p.id);
    const article = findLinkedArticle(p, articles, byUrl);
    if (article && !article.xPost) {
      article.xPost = p.xPost;
      continue;
    }
    standalonePosts.push(p);
  }

  return [...articles, ...standalonePosts].sort((a, b) => {
    const ta = a.publishedAt ? Date.parse(a.publishedAt) : 0;
    const tb = b.publishedAt ? Date.parse(b.publishedAt) : 0;
    return tb - ta;
  });
}

function findLinkedArticle(post: Candidate, articles: Candidate[], byUrl: Map<string, Candidate>): Candidate | undefined {
  if (post.linkedArticleUrl) {
    const hit = byUrl.get(normalizeUrl(post.linkedArticleUrl));
    if (hit) return hit;
  }
  const body = titleKey(post.xPost?.text ?? post.summary);
  if (!body) return undefined;
  return articles.find((a) => {
    const tk = titleKey(a.title);
    return tk.length >= MIN_TITLE_MATCH && body.includes(tk.slice(0, Math.max(MIN_TITLE_MATCH, Math.floor(tk.length * 0.7))));
  });
}
