// 検索の取りまとめ。記事ソースとXソースを独立に呼び、片方が失敗しても他方の結果は返す。
// ライブ検索の失敗時にデモデータで穴埋めはしない(画面側で「デモで試す」を明示的に選ぶ)。
import "server-only";
import { enabledFeeds, FEEDS } from "../config";
import type { Candidate, ProviderReport, SearchResponse } from "../types";
import { searchDemo } from "./demo";
import { searchFeedTerms } from "./feeds";
import { SourceError } from "./http";
import { mergeCandidates } from "./merge";
import { isXConfigured, searchX } from "./xApi";
import { isAiSearchAvailable, searchWithAi } from "./aiSearch";
import { readAlerts } from "./alerts";

export async function runSearch(
  query: string,
  mode: "live" | "demo",
  related: string[] = [],
  alerts: string[] = [],
): Promise<SearchResponse> {
  const fetchedAt = new Date().toISOString();
  if (mode === "demo") {
    const items = mergeCandidates([query, ...related].map((t) => searchDemo(t)));
    return {
      query,
      mode,
      items,
      providers: [{ id: "demo", label: "デモ用サンプル", kind: "article", state: "ok", count: items.length }],
      failed: false,
      fetchedAt,
      related,
    };
  }

  const feeds = enabledFeeds();
  type Result = { report: ProviderReport; items: Candidate[] };
  const tasks: Promise<Result>[] = feeds.map(async (feed): Promise<Result> => {
    try {
      const items = await searchFeedTerms(feed, query, related);
      return { report: { id: feed.id, label: feed.label, kind: "article", state: "ok", count: items.length }, items };
    } catch (e) {
      return {
        report: { id: feed.id, label: feed.label, kind: "article", state: "error", count: 0, message: errMsg(e) },
        items: [],
      };
    }
  });
  for (const f of FEEDS.filter((f) => !feeds.includes(f))) {
    tasks.push(
      Promise.resolve<Result>({
        report: { id: f.id, label: f.label, kind: "article", state: "skipped", count: 0, message: "設定で除外" },
        items: [],
      }),
    );
  }
  if (alerts.length > 0) {
    tasks.push(
      (async (): Promise<Result> => {
        try {
          const items = await readAlerts(alerts, query);
          return { report: { id: "google_alerts", label: "Googleアラート", kind: "article", state: "ok", count: items.length }, items };
        } catch (e) {
          return {
            report: { id: "google_alerts", label: "Googleアラート", kind: "article", state: "error", count: 0, message: errMsg(e) },
            items: [],
          };
        }
      })(),
    );
  }
  tasks.push(
    (async (): Promise<Result> => {
      if (!isXConfigured()) {
        return {
          report: {
            id: "x_api",
            label: "X 投稿検索",
            kind: "x",
            state: "unconfigured",
            count: 0,
            message: "X_BEARER_TOKEN 未設定。X投稿はURL貼り付けで取り込めます。",
          },
          items: [],
        };
      }
      try {
        const items = await searchX(query, related);
        return { report: { id: "x_api", label: "X 投稿検索", kind: "x", state: "ok", count: items.length }, items };
      } catch (e) {
        return { report: { id: "x_api", label: "X 投稿検索", kind: "x", state: "error", count: 0, message: errMsg(e) }, items: [] };
      }
    })(),
  );

  const results = await Promise.all(tasks);

  // Google ニュースが使えない(サーバーからの取得拒否など)ときは、Claude の Web検索で代わりに探す
  const gn = results.find((r) => r.report.id === "google_news");
  if (gn && gn.report.state !== "ok" && isAiSearchAvailable()) {
    try {
      const aiItems = await searchWithAi(query, related);
      results.push({
        report: { id: "ai_search", label: "AI Web検索(Claude)", kind: "article", state: "ok", count: aiItems.length },
        items: aiItems,
      });
      gn.report = { ...gn.report, state: "skipped", message: `${gn.report.message ?? "取得できません"}。AI Web検索で代替しました` };
    } catch (e) {
      results.push({
        report: { id: "ai_search", label: "AI Web検索(Claude)", kind: "article", state: "error", count: 0, message: errMsg(e) },
        items: [],
      });
    }
  }

  const items = mergeCandidates(results.map((r) => r.items));
  const articleReports = results.map((r) => r.report).filter((r) => r.kind === "article" && r.state !== "skipped");
  const failed = articleReports.length > 0 && articleReports.every((r) => r.state === "error");
  // Googleアラートや他の媒体で取れていれば、Google ニュースの失敗は「一部の失敗」として扱う
  const gnBlocked = results.find((r) => r.report.id === "google_news" && r.report.state === "error");
  if (gnBlocked && items.length > 0 && results.some((r) => r.report.id === "google_alerts" && r.report.state === "ok")) {
    gnBlocked.report = { ...gnBlocked.report, state: "skipped" };
  }
  return { query, mode, items, providers: results.map((r) => r.report), failed, fetchedAt, related, alertCount: alerts.length };
}

function errMsg(e: unknown): string {
  if (e instanceof SourceError) return e.message;
  return "取得に失敗しました";
}
