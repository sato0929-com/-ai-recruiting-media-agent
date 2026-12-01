import { NextResponse } from "next/server";
import { isAlertFeedUrl } from "@/lib/sources/alerts";
import { cleanRelated } from "@/lib/sources/related";
import { runSearch } from "@/lib/sources/search";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim().slice(0, 100);
  const mode = searchParams.get("mode") === "demo" ? "demo" : "live";
  if (!q) return NextResponse.json({ error: "検索語を入力してください" }, { status: 400 });
  const related = cleanRelated((searchParams.get("related") || "").split(","), q);
  const alerts = (searchParams.get("alerts") || "").split(" ").map((u) => u.trim()).filter(isAlertFeedUrl).slice(0, 5);
  const result = await runSearch(q, mode, related, alerts);
  return NextResponse.json(result);
}
