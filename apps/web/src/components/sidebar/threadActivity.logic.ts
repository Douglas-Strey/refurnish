/** Columns of the sidebar's activity graph. */
export const ACTIVITY_WEEKS = 20;
export const ACTIVITY_WEEKDAYS = 7;

export type ActivityLevel = 0 | 1 | 2 | 3 | 4;

export interface ActivityDay {
  readonly date: Date;
  readonly count: number;
  readonly level: ActivityLevel;
  readonly isToday: boolean;
  /** Later this week, so there is nothing to count yet. */
  readonly isFuture: boolean;
}

export interface ActivityStats {
  readonly threads: number;
  readonly activeDays: number;
  readonly currentStreak: number;
  readonly longestStreak: number;
  readonly busiestDay: number;
}

const pad = (value: number) => String(value).padStart(2, "0");

/** The local calendar day as `YYYY-MM-DD`. */
export const activityDayKey = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Noon, so adding days never lands on another date when clocks change. */
function dateOfKey(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year!, month! - 1, day!, 12);
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

/** Quartiles of the active days, so one very busy day does not wash out the rest. */
function levelThresholds(counts: ReadonlyArray<number>): ReadonlyArray<number> {
  const active = counts.filter((count) => count > 0).sort((a, b) => a - b);
  if (active.length === 0) return [];
  return [0.25, 0.5, 0.75].map((share) => active[Math.floor((active.length - 1) * share)]!);
}

function levelOf(count: number, thresholds: ReadonlyArray<number>): ActivityLevel {
  if (count === 0) return 0;
  return (1 + thresholds.filter((threshold) => count > threshold).length) as ActivityLevel;
}

/** Whole weeks ending with the one that holds `todayKey`, oldest first, seven days each. */
export function buildActivityDays(input: {
  readonly counts: ReadonlyMap<string, number>;
  readonly todayKey: string;
  readonly weekStartsOn: number;
}): ReadonlyArray<ActivityDay> {
  const today = dateOfKey(input.todayKey);
  const weekday = (today.getDay() - input.weekStartsOn + 7) % 7;
  const first = addDays(today, -weekday - (ACTIVITY_WEEKS - 1) * ACTIVITY_WEEKDAYS);
  const dates = Array.from({ length: ACTIVITY_WEEKS * ACTIVITY_WEEKDAYS }, (_, index) =>
    addDays(first, index),
  );
  const counts = dates.map((date) => input.counts.get(activityDayKey(date)) ?? 0);
  const thresholds = levelThresholds(counts);
  return dates.map((date, index) => ({
    date,
    count: counts[index]!,
    level: levelOf(counts[index]!, thresholds),
    isToday: activityDayKey(date) === input.todayKey,
    isFuture: date > today,
  }));
}

export function activityStats(
  counts: ReadonlyMap<string, number>,
  todayKey: string,
): ActivityStats {
  const active = [...counts].filter(([, count]) => count > 0);
  const days = new Set(active.map(([key]) => key));
  const previousDay = (key: string) => activityDayKey(addDays(dateOfKey(key), -1));

  let longestStreak = 0;
  let streak = 0;
  let last: string | null = null;
  for (const key of [...days].sort()) {
    streak = last !== null && previousDay(key) === last ? streak + 1 : 1;
    longestStreak = Math.max(longestStreak, streak);
    last = key;
  }

  // A streak still stands while today has no thread yet.
  let cursor = days.has(todayKey) ? todayKey : previousDay(todayKey);
  let currentStreak = 0;
  while (days.has(cursor)) {
    currentStreak += 1;
    cursor = previousDay(cursor);
  }

  return {
    threads: active.reduce((total, [, count]) => total + count, 0),
    activeDays: days.size,
    currentStreak,
    longestStreak,
    busiestDay: active.reduce((most, [, count]) => Math.max(most, count), 0),
  };
}

export type ActivityStatus = "loading" | "ready" | "failed";

/**
 * The older settled threads to count for one machine, and whether any are still missing. `kept` is
 * what an earlier read brought. Without a read, an empty list only means none when the server
 * counted none: before its first answer the count is null and proves nothing.
 */
export function resolveOlderThreads<Thread>(input: {
  readonly olderCount: number | null;
  readonly pages: {
    readonly rows: ReadonlyArray<Thread>;
    readonly status: "ready" | "pending" | "failed";
  };
  readonly kept: ReadonlyArray<Thread> | undefined;
  /** Whether an answer can still be on its way; a machine that is off holds no one back. */
  readonly reachable: boolean;
}): { readonly rows: ReadonlyArray<Thread>; readonly status: ActivityStatus } {
  const { kept, olderCount, pages } = input;
  if (olderCount === 0) return { rows: [], status: "ready" };
  if (pages.status === "ready" && pages.rows.length > 0) {
    return { rows: pages.rows, status: "ready" };
  }
  if (kept !== undefined) return { rows: kept, status: "ready" };
  // Shells that are not in yet are the caller's to wait for.
  if (olderCount === null) return { rows: [], status: "ready" };
  if (pages.status === "failed") return { rows: pages.rows, status: "failed" };
  return { rows: pages.rows, status: input.reachable ? "loading" : "ready" };
}
