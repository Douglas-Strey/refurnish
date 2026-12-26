import { ACTIVITY_WEEKDAYS, ACTIVITY_WEEKS } from "./threadActivity.logic";

/** A cell of the graph: week column and weekday row. Columns outside it are off screen. */
export interface SnakeCell {
  readonly x: number;
  readonly y: number;
}

export const SNAKE_LENGTH = 4;
const STEP_MS = 45;

const cellId = ({ x, y }: SnakeCell) => `${x}:${y}`;
export const snakeCellIndex = ({ x, y }: SnakeCell) => x * ACTIVITY_WEEKDAYS + y;

/** Shortest way from the head to a cell `isTarget` accepts, never through the snake's own body. */
function walkTo(
  body: ReadonlyArray<SnakeCell>,
  isTarget: (cell: SnakeCell) => boolean,
): ReadonlyArray<SnakeCell> | null {
  const head = body.at(-1)!;
  const neck = body.at(-2)!;
  const ahead = { x: head.x - neck.x, y: head.y - neck.y };
  // Straight on first, so ties do not zigzag.
  const steps = [
    ahead,
    { x: ahead.y, y: ahead.x },
    { x: -ahead.y, y: -ahead.x },
    { x: -ahead.x, y: -ahead.y },
  ];
  const seen = new Set(body.map(cellId));
  let paths: ReadonlyArray<ReadonlyArray<SnakeCell>> = [[head]];
  while (paths.length > 0) {
    const next: Array<ReadonlyArray<SnakeCell>> = [];
    for (const path of paths) {
      const from = path.at(-1)!;
      for (const step of steps) {
        const cell = { x: from.x + step.x, y: from.y + step.y };
        const inside =
          cell.x >= -1 && cell.x <= ACTIVITY_WEEKS && cell.y >= 0 && cell.y < ACTIVITY_WEEKDAYS;
        if (!inside || seen.has(cellId(cell))) continue;
        seen.add(cellId(cell));
        const walked = [...path, cell];
        if (isTarget(cell)) return walked.slice(1);
        next.push(walked);
      }
    }
    paths = next;
  }
  return null;
}

/** Every cell the head visits: in from the left, over each day with threads, out of a side. */
export function snakePath(food: ReadonlySet<number>): ReadonlyArray<SnakeCell> {
  const row = Math.floor(ACTIVITY_WEEKDAYS / 2);
  const path: SnakeCell[] = Array.from({ length: SNAKE_LENGTH }, (_, index) => ({
    x: index - SNAKE_LENGTH,
    y: row,
  }));
  const left = new Set(food);
  const isInside = (cell: SnakeCell) => cell.x >= 0 && cell.x < ACTIVITY_WEEKS;
  while (left.size > 0) {
    const walk = walkTo(
      path.slice(-SNAKE_LENGTH),
      (cell) => isInside(cell) && left.has(snakeCellIndex(cell)),
    );
    if (walk === null) break;
    for (const cell of walk) {
      path.push(cell);
      if (isInside(cell)) left.delete(snakeCellIndex(cell));
    }
  }
  const exit = walkTo(path.slice(-SNAKE_LENGTH), (cell) => !isInside(cell));
  if (exit !== null) {
    path.push(...exit);
    const { x, y } = path.at(-1)!;
    const direction = x < 0 ? -1 : 1;
    for (let step = 1; step <= SNAKE_LENGTH; step += 1) path.push({ x: x + direction * step, y });
  }
  return path;
}

/**
 * Runs the snake once over the graph and returns a stop function. It moves the DOM itself, as a
 * render per step would redraw the graph some twenty times a second.
 */
export function playActivitySnake(input: {
  readonly segments: ReadonlyArray<HTMLElement>;
  readonly cells: ReadonlyArray<Element>;
  readonly bar: HTMLElement;
  readonly food: ReadonlySet<number>;
  readonly onEnd: () => void;
}): () => void {
  const path = snakePath(input.food);
  const lastStep = path.length - 1;
  const eaten = new Set<number>();
  let startedAt: number | null = null;
  let reached = 0;

  const finish = () => {
    cancelAnimationFrame(frame);
    for (const index of eaten) input.cells[index]?.removeAttribute("data-eaten");
    for (const segment of input.segments) segment.style.opacity = "0";
    input.onEnd();
  };
  const draw = (now: number) => {
    startedAt ??= now;
    const progress = Math.min((now - startedAt) / STEP_MS + SNAKE_LENGTH - 1, lastStep);
    const step = Math.floor(progress);
    for (; reached <= step; reached += 1) {
      const index = snakeCellIndex(path[reached]!);
      if (!input.food.has(index) || eaten.has(index)) continue;
      eaten.add(index);
      input.cells[index]?.setAttribute("data-eaten", "");
      input.bar.style.transform = `scaleX(${eaten.size / input.food.size})`;
    }
    for (const [offset, segment] of input.segments.entries()) {
      const from = path[Math.max(0, step - offset)]!;
      const to = path[Math.min(lastStep, Math.max(0, step - offset + 1))]!;
      const between = progress - step;
      const x = from.x + (to.x - from.x) * between;
      const y = from.y + (to.y - from.y) * between;
      // A segment is as wide as a cell, so 100% plus the gap is one column.
      segment.style.transform = `translate(calc(${x} * (100% + 3px)), calc(${y} * (100% + 3px))) scale(${1.15 - offset * 0.13})`;
      segment.style.opacity = "1";
    }
    if (progress >= lastStep) return finish();
    frame = requestAnimationFrame(draw);
  };
  let frame = requestAnimationFrame(draw);
  return finish;
}
