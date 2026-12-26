import { part, plural, T, useGT, useLocale } from "gt-react";
import { WormIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useNowMinute } from "../../hooks/useNowMinute";
import { cn } from "../../lib/utils";
import { retryThreadActivity, useThreadActivity } from "../../state/threadActivity";
import { weekStartsOn } from "../../timestampFormat";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../ui/popover";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { playActivitySnake, SNAKE_LENGTH } from "./activitySnake";
import {
  ACTIVITY_WEEKS,
  type ActivityDay,
  activityDayKey,
  type ActivityLevel,
  activityStats,
  buildActivityDays,
} from "./threadActivity.logic";

const LEVEL_CLASS_NAME: Record<ActivityLevel, string> = {
  0: "bg-transparent",
  1: "bg-activity-1",
  2: "bg-activity-2",
  3: "bg-activity-3",
  4: "bg-activity-4",
};
const LEVELS = [0, 1, 2, 3, 4] as const;

function ActivityCell({ day, shown, week }: { day: ActivityDay; shown: boolean; week: number }) {
  const gt = useGT();
  const locale = useLocale();
  if (day.isFuture) return <span data-activity-cell />;
  const date = day.date.toLocaleDateString(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const { count } = day;
  return (
    <SharedTooltipTrigger
      label={
        count === 0
          ? gt`No threads · ${{ date }}`
          : gt`${plural({ count }, { one: part`${{ count }} thread`, other: part`${{ count }} threads` })} · ${{ date }}`
      }
      render={
        <span
          className={cn(
            "aspect-square rounded-xs bg-foreground/8",
            day.isToday && "ring-1 ring-foreground/50",
          )}
        >
          <span
            className={cn(
              "block size-full rounded-[inherit] transition-[opacity,scale,background-color] duration-200 ease-out data-eaten:scale-50 data-eaten:opacity-0 data-eaten:delay-0! motion-reduce:transition-none",
              !shown && "opacity-0",
              LEVEL_CLASS_NAME[day.level],
            )}
            data-activity-cell
            style={{ transitionDelay: `${week * 12}ms` }}
          />
        </span>
      }
    />
  );
}

function ActivityStat({
  value,
  label,
  wide = false,
}: {
  value: number;
  label: string;
  wide?: boolean;
}) {
  return (
    <div className={cn("flex flex-col-reverse justify-end", wide && "col-span-2")}>
      <dt className="text-meta text-muted-foreground">{label}</dt>
      <dd className="font-semibold text-foreground text-lg leading-tight tabular-nums">
        {value.toLocaleString(useLocale())}
      </dd>
    </div>
  );
}

/** A graph of the threads the user started, one square a day, above the sidebar's links. */
export function SidebarActivity() {
  const gt = useGT();
  const { counts, status } = useThreadActivity();
  const todayKey = activityDayKey(new Date(useNowMinute()));
  const days = buildActivityDays({ counts, todayKey, weekStartsOn: weekStartsOn ?? 0 });
  const stats = activityStats(counts, todayKey);
  const count = days.reduce((total, day) => total + day.count, 0);
  const weeks = ACTIVITY_WEEKS;
  const shown = status !== "loading";
  // Without the older threads a total would be wrong, so the numbers wait for them.
  const complete = status === "ready";

  const gridRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const stopSnakeRef = useRef<(() => void) | null>(null);
  const [snakeRuns, setSnakeRuns] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stops the snake's animation frames when the graph unmounts
  useEffect(() => () => stopSnakeRef.current?.(), []);

  const toggleSnake = () => {
    if (stopSnakeRef.current) {
      stopSnakeRef.current();
      return;
    }
    const grid = gridRef.current;
    const bar = barRef.current;
    if (!grid || !bar) return;
    bar.style.transform = "scaleX(0)";
    setSnakeRuns(true);
    stopSnakeRef.current = playActivitySnake({
      bar,
      cells: [...grid.querySelectorAll("[data-activity-cell]")],
      segments: [...grid.querySelectorAll<HTMLElement>("[data-activity-snake]")],
      food: new Set(days.flatMap((day, index) => (day.count > 0 ? [index] : []))),
      onEnd: () => {
        stopSnakeRef.current = null;
        setSnakeRuns(false);
      },
    });
  };

  return (
    <section
      aria-label={gt`Activity`}
      className="@container flex flex-col gap-1.5 [@media(max-height:36rem)]:hidden"
      data-sidebar-activity
    >
      <Popover>
        <PopoverTrigger
          disabled={!complete}
          render={<Button className="w-full justify-between" size="xs" variant="ghost-muted" />}
        >
          <span className="text-foreground">
            <T>Activity</T>
          </span>
          <span
            className={cn(
              "min-w-0 truncate font-normal tabular-nums transition-opacity duration-200 motion-reduce:transition-none",
              !complete && "invisible opacity-0",
            )}
          >
            <span className="@max-[14.5rem]:hidden">
              {gt`${plural({ count }, { one: part`${{ count }} thread`, other: part`${{ count }} threads` })} · ${{ weeks }} weeks`}
            </span>
            <span className="@[14.5rem]:hidden">
              {gt`${plural({ count }, { one: part`${{ count }} thread`, other: part`${{ count }} threads` })}`}
            </span>
          </span>
        </PopoverTrigger>
        <PopoverPopup align="start" side="top" width="sm">
          <div className="flex flex-col gap-3">
            <PopoverTitle>
              <T>Activity</T>
            </PopoverTitle>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
              <ActivityStat label={gt`threads started`} value={stats.threads} />
              <ActivityStat label={gt`active days`} value={stats.activeDays} />
              <ActivityStat label={gt`days in a row now`} value={stats.currentStreak} />
              <ActivityStat label={gt`longest run of days`} value={stats.longestStreak} />
              <ActivityStat label={gt`threads on the busiest day`} wide value={stats.busiestDay} />
            </dl>
            <p className="text-meta text-muted-foreground">
              <T>
                Counts the threads you started, in every project and on every connected machine.
                Threads an agent opened and deleted threads are left out.
              </T>
            </p>
          </div>
        </PopoverPopup>
      </Popover>
      <div
        aria-busy={!shown}
        aria-label={
          complete
            ? gt`${plural({ count }, { one: part`${{ count }} thread`, other: part`${{ count }} threads` })} started in the last ${{ weeks }} weeks`
            : shown
              ? gt`Activity, without the older threads`
              : gt`Loading activity`
        }
        className="relative mx-1.75 overflow-clip [overflow-clip-margin:3px]"
        ref={gridRef}
        role="img"
      >
        <div className="grid grid-flow-col grid-cols-20 grid-rows-7 gap-0.75">
          {days.map((day, index) => (
            <ActivityCell
              day={day}
              key={activityDayKey(day.date)}
              shown={shown}
              week={Math.floor(index / 7)}
            />
          ))}
        </div>
        {Array.from({ length: SNAKE_LENGTH }, (_, index) => (
          <span
            className="pointer-events-none absolute top-0 left-0 aspect-square w-[calc((100%-57px)/20)] rounded-xs bg-activity-snake opacity-0"
            data-activity-snake
            key={index}
          />
        ))}
      </div>
      <div className="relative flex h-6 items-center justify-between gap-2 pr-1.75 pl-0.5">
        <SharedTooltipTrigger
          label={snakeRuns ? gt`Stop the snake` : gt`Release the snake`}
          render={
            <Button
              aria-label={snakeRuns ? gt`Stop the snake` : gt`Release the snake`}
              className="motion-reduce:invisible"
              disabled={!complete || count === 0}
              onClick={toggleSnake}
              size="icon-xs"
              variant="ghost-muted"
            >
              <WormIcon />
            </Button>
          }
        />
        {status === "failed" ? (
          <span role="status">
            <Button onClick={retryThreadActivity} size="xs" variant="ghost-warning">
              <T>Incomplete. Try again</T>
            </Button>
          </span>
        ) : (
          <span
            aria-hidden
            className={cn(
              "flex items-center gap-0.75 text-meta text-muted-foreground transition-opacity duration-200 motion-reduce:transition-none",
              snakeRuns && "opacity-0",
            )}
          >
            <span className="mr-1">
              <T context="start of a color scale, few threads">Less</T>
            </span>
            {LEVELS.map((level) => (
              <span className="size-2 rounded-xs bg-foreground/8" key={level}>
                <span
                  className={cn("block size-full rounded-[inherit]", LEVEL_CLASS_NAME[level])}
                />
              </span>
            ))}
            <span className="ml-1">
              <T context="end of a color scale, many threads">More</T>
            </span>
          </span>
        )}
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute right-1.75 left-9 h-2 origin-left rounded-xs bg-activity-2 transition-opacity duration-200 motion-reduce:transition-none",
            !snakeRuns && "opacity-0",
          )}
          ref={barRef}
        />
      </div>
    </section>
  );
}
