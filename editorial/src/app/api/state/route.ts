import { NextResponse } from "next/server";
import { applyOp, loadState } from "@/lib/store/fileStore";
import type { StateOp } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await loadState());
  } catch {
    return NextResponse.json({ error: "保存データを読み込めませんでした" }, { status: 500 });
  }
}

const OPS = new Set(["setThemes", "saveCandidate", "unsaveCandidate", "upsertDraft", "removeDraft"]);

export async function POST(req: Request) {
  const op = (await req.json().catch(() => null)) as StateOp | null;
  if (!op || !OPS.has(op.op)) return NextResponse.json({ error: "不正な操作です" }, { status: 400 });
  try {
    return NextResponse.json(await applyOp(op));
  } catch {
    return NextResponse.json({ error: "保存に失敗しました" }, { status: 500 });
  }
}
