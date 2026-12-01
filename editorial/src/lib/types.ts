// アプリ全体で使う型。サーバー・クライアントの両方から読み込む。

export type CandidateKind = "article" | "x";

/** 候補をどこから取得したか */
export type ProviderId =
  | "bing_news"
  | "google_news"
  | "itmedia_business"
  | "itmedia_aiplus"
  | "prtimes"
  | "yahoo_business"
  | "toyokeizai"
  | "diamond"
  | "president"
  | "businessinsider"
  | "x_api"
  | "x_oembed"
  | "url"
  | "ai_search"
  | "google_alerts"
  | "demo";

/**
 * 生成に使える情報の範囲。
 * - headline: 見出し(と媒体名)だけ
 * - summary: 見出し+概要(RSSのdescriptionやog:description)
 * - post: X投稿の本文
 */
export type ContentLevel = "headline" | "summary" | "post";

export interface XPostRef {
  id: string;
  url: string;
  authorName: string;
  authorHandle: string;
  text: string;
  createdAt: string | null;
}

export interface Candidate {
  /** 正規化したURLから作る安定ID。同じ記事は同じIDになる。 */
  id: string;
  kind: CandidateKind;
  title: string;
  /** 媒体名(記事)または表示名(X) */
  source: string;
  publishedAt: string | null;
  /** 要点。取得できなかった場合は空文字。 */
  summary: string;
  /** 元情報のURL。記事ならその記事、Xなら投稿URL。 */
  url: string;
  /** 記事を紹介したX投稿(対応が確認できた場合のみ)、またはX候補自身の投稿 */
  xPost?: XPostRef;
  /** X候補が紹介している記事のURL(対応が確認できた場合のみ) */
  linkedArticleUrl?: string;
  provider: ProviderId;
  contentLevel: ContentLevel;
  isDemo: boolean;
  /** この候補に該当した検索語 */
  matchedQueries: string[];
}

export interface SavedCandidate extends Candidate {
  savedAt: string;
}

export type ProviderState = "ok" | "error" | "unconfigured" | "skipped";

export interface ProviderReport {
  id: ProviderId;
  label: string;
  kind: CandidateKind;
  state: ProviderState;
  count: number;
  message?: string;
}

export interface SearchResponse {
  query: string;
  mode: "live" | "demo";
  items: Candidate[];
  providers: ProviderReport[];
  /** ライブ検索ですべての記事ソースが失敗した */
  failed: boolean;
  fetchedAt: string;
  /** 一緒に検索した関連ワード */
  related: string[];
  /** 読み込んだ Googleアラート の数 */
  alertCount?: number;
}

export type Angle = "A" | "B" | "C";

export interface Variant {
  id: string;
  angle: Angle;
  /** 例: 「このニュースのどこに注目したか」 */
  label: string;
  body: string;
}

export type PostFormat = "link" | "quote";

export type DraftStatus = "draft" | "ready" | "posted";

export const STATUS_LABEL: Record<DraftStatus, string> = {
  draft: "下書き",
  ready: "投稿待ち",
  posted: "投稿済み",
};

export const FORMAT_LABEL: Record<PostFormat, string> = {
  link: "記事リンク投稿",
  quote: "X引用投稿",
};

export interface GenerationInfo {
  mode: "claude" | "demo";
  model?: string;
  contentLevel: ContentLevel;
  generatedAt: string;
  /** 自分の一言が入っていたか(Cの切り口が変わる) */
  hadUserNote: boolean;
}

/** AIが元記事の本文を読んで抜き出した事実 */
export interface ArticleResearch {
  found: boolean;
  facts: string[];
  sourceUrl: string | null;
  sourceTitle: string | null;
  at: string;
}

export interface Draft {
  id: string;
  candidate: Candidate;
  format: PostFormat;
  /** 記事リンク投稿に添えるURL(元記事URLに差し替え可能) */
  linkUrl: string;
  userNote: string;
  /** 本人が貼り付けた記事の要点メモ */
  articleNotes: string;
  variants: Variant[];
  selectedVariantId: string | null;
  body: string;
  /** 生成案から手で書き換えたか */
  bodyEdited: boolean;
  /** 置き換え前に退避した手直し原稿 */
  manualVersions: { body: string; savedAt: string }[];
  generation: GenerationInfo | null;
  /** 元記事を読んだ結果(読んでいなければ未設定) */
  research?: ArticleResearch | null;
  scheduledDate: string | null;
  status: DraftStatus;
  postedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Theme {
  id: string;
  label: string;
  /** 一緒に検索する関連ワード(未設定なら初期候補を使う) */
  related?: string[];
  /** このテーマの Googleアラート のRSSフィードURL */
  alerts?: string[];
}

export interface AppState {
  themes: Theme[];
  saved: SavedCandidate[];
  drafts: Draft[];
  version: number;
}

export type ConnectorMode = "live" | "unconfigured";

export interface StatusResponse {
  articles: { mode: ConnectorMode; feeds: { id: ProviderId; label: string; url: string; note: string }[] };
  x: { mode: ConnectorMode; note: string };
  generation: { mode: ConnectorMode; model: string | null };
  storage: { file: string };
  /** ログインが有効か(サーバー公開時) */
  auth: boolean;
}

export type StateOp =
  | { op: "setThemes"; themes: Theme[] }
  | { op: "saveCandidate"; candidate: Candidate }
  | { op: "unsaveCandidate"; id: string }
  | { op: "upsertDraft"; draft: Draft }
  | { op: "removeDraft"; id: string };
