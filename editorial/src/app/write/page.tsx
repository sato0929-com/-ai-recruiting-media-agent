import { Suspense } from "react";
import { WriteView } from "@/components/WriteView";

export default function WritePage() {
  return (
    <Suspense fallback={<div className="page"><p className="muted">読み込み中…</p></div>}>
      <WriteView />
    </Suspense>
  );
}
