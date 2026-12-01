// ローカル運用: JSONファイル1つに保存する。書き込みは直列化し、一時ファイル経由で置き換える。
import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { AppState, StateOp } from "../types";
import { applyOpToState, initialState, normalizeState } from "./state";

let queue: Promise<unknown> = Promise.resolve();
function serialize<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

export function createFileBackend(file: string) {
  async function read(): Promise<AppState> {
    try {
      return normalizeState(JSON.parse(await fs.readFile(file, "utf8")) as Partial<AppState>);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return initialState();
      throw e;
    }
  }
  async function write(state: AppState) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(state, null, 2), "utf8");
    await fs.rename(tmp, file);
  }
  return {
    describe: () => file,
    load: () => serialize(read),
    apply: (op: StateOp) =>
      serialize(async () => {
        const s = applyOpToState(await read(), op);
        await write(s);
        return s;
      }),
  };
}
