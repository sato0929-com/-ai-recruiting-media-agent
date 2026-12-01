// 保存先の切り替え。EDITORIAL_GCS_BUCKET があれば Cloud Storage、なければローカルのJSONファイル。
import "server-only";
import { dataFile } from "../config";
import type { AppState, StateOp } from "../types";
import { createFileBackend } from "./fileBackend";
import { createGcsBackend } from "./gcsBackend";

interface Backend {
  describe: () => string;
  load: () => Promise<AppState>;
  apply: (op: StateOp) => Promise<AppState>;
}

let backend: Backend | null = null;

function getBackend(): Backend {
  if (backend) return backend;
  const bucket = process.env.EDITORIAL_GCS_BUCKET?.trim();
  backend = bucket
    ? createGcsBackend(bucket, process.env.EDITORIAL_GCS_OBJECT?.trim() || "editorial/state.json")
    : createFileBackend(dataFile());
  return backend;
}

export const loadState = () => getBackend().load();
export const applyOp = (op: StateOp) => getBackend().apply(op);
export const describeStorage = () => getBackend().describe();
