// 日付ユーティリティ(日本時間で扱う)。サーバー/クライアント共通。

const TZ = "Asia/Tokyo";

/** YYYY-MM-DD(日本時間) */
export function ymd(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  return parts; // en-CA は YYYY-MM-DD
}

export function todayYmd(): string {
  return ymd(new Date());
}

export function addDays(dateYmd: string, days: number): string {
  const [y, m, d] = dateYmd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** その日を含む週の月曜日 */
export function mondayOf(dateYmd: string): string {
  const [y, m, d] = dateYmd.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=日
  const diff = dow === 0 ? -6 : 1 - dow;
  return addDays(dateYmd, diff);
}

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

export function weekdayJa(dateYmd: string): string {
  const [y, m, d] = dateYmd.split("-").map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** 「11/30(月)」 */
export function shortDateJa(dateYmd: string): string {
  const [, m, d] = dateYmd.split("-").map(Number);
  return `${m}/${d}(${weekdayJa(dateYmd)})`;
}

/** 記事の公開日時を「2026.11.29」形式で(日本時間) */
export function displayDate(iso: string | null): string {
  if (!iso) return "日付不明";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "日付不明";
  return ymd(d).replace(/-/g, ".");
}

/** 予定日の初期値: 明日以降で、まだ下書きが入っていない最初の日 */
export function nextOpenDate(taken: (string | null)[], from = todayYmd()): string {
  const used = new Set(taken.filter(Boolean));
  let day = addDays(from, 1);
  for (let i = 0; i < 60; i++) {
    if (!used.has(day)) return day;
    day = addDays(day, 1);
  }
  return addDays(from, 1);
}
