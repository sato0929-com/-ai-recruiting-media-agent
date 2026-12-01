// サーバー運用: Cloud Storage の非公開バケットに JSON を1つ保存する。
// 複数の書き込みが重なっても上書きし合わないよう、世代番号(generation)の一致を条件に保存し、
// 競合したら読み直してやり直す(楽観的ロック)。Cloud Run 上では認証は自動(サービスアカウント)。
import "server-only";
import { Storage } from "@google-cloud/storage";
import type { AppState, StateOp } from "../types";
import { applyOpToState, initialState, normalizeState } from "./state";

const MAX_RETRY = 8;

function statusOf(e: unknown): number | undefined {
  const code = (e as { code?: unknown })?.code;
  return typeof code === "number" ? code : undefined;
}

export function createGcsBackend(bucketName: string, objectName: string, storage: Storage = new Storage()) {
  const bucket = storage.bucket(bucketName);

  async function read(): Promise<{ state: AppState; generation: number }> {
    for (let attempt = 0; attempt < MAX_RETRY; attempt++) {
      let generation: number;
      try {
        const [meta] = await bucket.file(objectName).getMetadata();
        generation = Number(meta.generation);
      } catch (e) {
        if (statusOf(e) === 404) return { state: initialState(), generation: 0 };
        throw e;
      }
      try {
        // 確認した世代そのものを取得する(読む間に更新されても中身と世代番号が食い違わない)
        const [buf] = await bucket.file(objectName, { generation }).download();
        return { state: normalizeState(JSON.parse(buf.toString("utf8")) as Partial<AppState>), generation };
      } catch (e) {
        // その世代が直前の保存で置き換わっていた → 最新を読み直す
        if (statusOf(e) === 404) continue;
        throw e;
      }
    }
    throw new Error("保存データを読み込めませんでした。もう一度お試しください");
  }

  return {
    describe: () => `gs://${bucketName}/${objectName}`,
    load: async () => (await read()).state,
    apply: async (op: StateOp): Promise<AppState> => {
      for (let attempt = 0; attempt < MAX_RETRY; attempt++) {
        const { state, generation } = await read();
        const next = applyOpToState(state, op);
        try {
          await bucket.file(objectName).save(JSON.stringify(next), {
            contentType: "application/json; charset=utf-8",
            resumable: false,
            // 0 は「まだ存在しないときだけ作成」
            preconditionOpts: { ifGenerationMatch: generation },
            metadata: { cacheControl: "no-store" },
          });
          return next;
        } catch (e) {
          if (statusOf(e) === 412) {
            await new Promise((r) => setTimeout(r, 50 * (attempt + 1)));
            continue;
          }
          throw e;
        }
      }
      throw new Error("保存が混み合っています。もう一度お試しください");
    },
  };
}
