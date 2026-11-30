import { NextResponse } from "next/server";
import { fetchPageMeta, importFromUrl } from "@/lib/sources/importUrl";
import { SourceError } from "@/lib/sources/http";
import { truncate } from "@/lib/text/normalize";

export const dynamic = "force-dynamic";

/** URLを候補として取り込む */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { url?: string; metaOnly?: boolean };
  if (!body.url) return NextResponse.json({ error: "URLを入力してください" }, { status: 400 });
  try {
    if (body.metaOnly) {
      // 書く画面の「元記事から概要を取得」用
      const m = await fetchPageMeta(body.url);
      if (/news\.google\.com/.test(m.finalUrl)) {
        return NextResponse.json(
          { error: "Google ニュース経由のURLのため、元記事の概要を自動取得できませんでした。元記事を開いて要点を貼り付けてください。" },
          { status: 422 },
        );
      }
      return NextResponse.json({ description: truncate(m.description, 400), finalUrl: m.finalUrl, title: m.title });
    }
    const candidate = await importFromUrl(body.url);
    return NextResponse.json({ candidate });
  } catch (e) {
    const msg = e instanceof SourceError ? e.message : "取り込みに失敗しました";
    return NextResponse.json({ error: `取り込めませんでした(${msg})` }, { status: 502 });
  }
}
