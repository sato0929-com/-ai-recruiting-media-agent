import { NextResponse } from "next/server";
import path from "node:path";
import { anthropicKey, claudeModel, dataFile, enabledFeeds } from "@/lib/config";
import { isXConfigured } from "@/lib/sources/xApi";
import type { StatusResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

/** 各外部連携の接続状況。キーの値は返さない。 */
export async function GET() {
  const feeds = enabledFeeds().map((f) => ({
    id: f.id,
    label: f.label,
    url: typeof f.url === "string" ? f.url : f.url("(検索語)"),
    note: f.note,
  }));
  const body: StatusResponse = {
    articles: { mode: feeds.length ? "live" : "unconfigured", feeds },
    x: {
      mode: isXConfigured() ? "live" : "unconfigured",
      note: isXConfigured()
        ? "X API v2 Recent Search(直近7日・従量課金)"
        : "X_BEARER_TOKEN 未設定。X投稿URLの貼り付け取り込み(公式oEmbed)と手動の引用投稿は使えます。",
    },
    generation: { mode: anthropicKey() ? "live" : "unconfigured", model: anthropicKey() ? claudeModel() : null },
    storage: { file: path.relative(process.cwd(), dataFile()) || dataFile() },
  };
  return NextResponse.json(body);
}
