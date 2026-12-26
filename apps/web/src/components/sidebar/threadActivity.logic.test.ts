import { describe, expect, it } from "vite-plus/test";

import { SNAKE_LENGTH, snakeCellIndex, snakePath } from "./activitySnake";
import {
  ACTIVITY_WEEKDAYS,
  ACTIVITY_WEEKS,
  activityDayKey,
  activityStats,
  buildActivityDays,
  resolveOlderThreads,
} from "./threadActivity.logic";

describe("buildActivityDays", () => {
  it("ends in the current week and leaves its later days empty", () => {
    // A Thursday, in weeks that start on Sunday.
    const days = buildActivityDays({
      counts: new Map([["2026-12-24", 3]]),
      todayKey: "2026-12-24",
      weekStartsOn: 0,
    });
    expect(days).toHaveLength(ACTIVITY_WEEKS * ACTIVITY_WEEKDAYS);
    expect(activityDayKey(days.at(-1)!.date)).toBe("2026-12-26");
    expect(days.filter((day) => day.isFuture)).toHaveLength(2);
    expect(days.find((day) => day.isToday)).toMatchObject({ count: 3, level: 1 });
  });

  it("spreads levels over the active days, so one busy day does not flatten the rest", () => {
    const counts = new Map([1, 2, 3, 4, 90].map((count, index) => [`2026-12-1${index}`, count]));
    const levels = buildActivityDays({ counts, todayKey: "2026-12-24", weekStartsOn: 0 })
      .filter((day) => day.count > 0)
      .map((day) => day.level);
    expect(levels).toEqual([1, 1, 2, 3, 4]);
  });
});

describe("activityStats", () => {
  it("counts streaks across months and keeps today's alive before its first thread", () => {
    const counts = new Map(
      ["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-22", "2026-12-23"].map((day) => [day, 2]),
    );
    expect(activityStats(counts, "2026-12-24")).toEqual({
      threads: 10,
      activeDays: 5,
      currentStreak: 2,
      longestStreak: 3,
      busiestDay: 2,
    });
    expect(activityStats(counts, "2026-12-25").currentStreak).toBe(0);
  });
});

describe("snakePath", () => {
  it("visits every day with threads one cell at a time without touching its own body", () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let round = 0; round < 40; round += 1) {
      const share = random();
      const food = new Set(
        Array.from({ length: ACTIVITY_WEEKS * ACTIVITY_WEEKDAYS }, (_, index) => index).filter(
          () => random() < share,
        ),
      );
      const path = snakePath(food);
      const visited = new Set(
        path.filter(({ x }) => x >= 0 && x < ACTIVITY_WEEKS).map(snakeCellIndex),
      );
      expect([...food].filter((index) => !visited.has(index))).toEqual([]);
      for (let index = 1; index < path.length; index += 1) {
        const [from, to] = [path[index - 1]!, path[index]!];
        expect(Math.abs(from.x - to.x) + Math.abs(from.y - to.y)).toBe(1);
        const body = path.slice(Math.max(0, index - SNAKE_LENGTH + 1), index);
        expect(body).not.toContainEqual(to);
      }
      expect(path.at(-1)!.x < 0 || path.at(-1)!.x >= ACTIVITY_WEEKS).toBe(true);
    }
  });
});

describe("resolveOlderThreads", () => {
  const resolve = (input: Partial<Parameters<typeof resolveOlderThreads<string>>[0]>) =>
    resolveOlderThreads<string>({
      olderCount: 2,
      pages: { rows: [], status: "ready" },
      kept: undefined,
      reachable: true,
      ...input,
    });

  it("only calls the count complete once the older threads are in", () => {
    // The server counted threads this client has not read: an empty list is not "none".
    expect(resolve({})).toEqual({ rows: [], status: "loading" });
    expect(resolve({ pages: { rows: ["a"], status: "pending" } }).status).toBe("loading");
    expect(resolve({ pages: { rows: ["a"], status: "failed" } })).toEqual({
      rows: ["a"],
      status: "failed",
    });
    expect(resolve({ pages: { rows: ["a", "b"], status: "ready" } })).toEqual({
      rows: ["a", "b"],
      status: "ready",
    });
    expect(resolve({ olderCount: 0 })).toEqual({ rows: [], status: "ready" });
    expect(resolve({ reachable: false }).status).toBe("ready");
  });

  it("keeps the last full read through a reconnect", () => {
    const kept = ["a", "b"];
    for (const status of ["pending", "failed"] as const) {
      expect(resolve({ kept, pages: { rows: ["a"], status } })).toEqual({
        rows: kept,
        status: "ready",
      });
    }
    expect(resolve({ kept, olderCount: null })).toEqual({ rows: kept, status: "ready" });
  });
});
