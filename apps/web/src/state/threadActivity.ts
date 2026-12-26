import { useAtomValue } from "@effect/atom-react";
import { enabledEnvironmentIds } from "@t3tools/client-runtime/state/connections";
import {
  type EnvironmentId,
  isListedThreadLineage,
  type OrchestrationV2ThreadShell,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { Atom } from "effect/reactivity";

import {
  activityDayKey,
  type ActivityStatus,
  resolveOlderThreads,
} from "../components/sidebar/threadActivity.logic";
import { environmentCatalog } from "../connection/catalog";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { environmentPresentations } from "./presentation";
import { allEnvironmentShellsBootstrappedAtom } from "./shell";
import { environmentThreadShells, olderSettledThreads } from "./threads";

// Reading stops at the first short page; this only bounds a very long history (1,000 threads).
const MAX_OLDER_PAGES = 40;

export interface ThreadActivity {
  /** Threads the user started per local day, keyed by `activityDayKey`. */
  readonly counts: ReadonlyMap<string, number>;
  /** `loading` until older settled threads are in, as without them past weeks look empty. */
  readonly status: ActivityStatus;
}

type ActivityThread = Pick<
  OrchestrationV2ThreadShell,
  "id" | "createdBy" | "createdAt" | "lineage"
>;

const startedByUser = (thread: ActivityThread) =>
  thread.createdBy === "user" && isListedThreadLineage(thread.lineage);

const olderScope = (environmentId: EnvironmentId) => ({ environmentId, projectIds: null });

// Pages are read again after a reconnect; the days already counted stay up meanwhile.
const olderRows = new Map<EnvironmentId, ReadonlyArray<ActivityThread>>();
let previous: ThreadActivity = { counts: new Map(), status: "loading" };

const threadActivityAtom = Atom.make((get): ThreadActivity => {
  let status: ActivityStatus = get(allEnvironmentShellsBootstrappedAtom) ? "ready" : "loading";
  const dayByThread = new Map<string, string>();
  const add = (environmentId: EnvironmentId, thread: ActivityThread) => {
    if (!startedByUser(thread)) return;
    dayByThread.set(
      `${environmentId}:${thread.id}`,
      activityDayKey(new Date(DateTime.toEpochMillis(thread.createdAt))),
    );
  };

  // Shells leave out all but the newest settled threads and only count the rest.
  for (const environmentId of enabledEnvironmentIds(get(environmentCatalog.catalogValueAtom))) {
    const older = get(olderSettledThreads.olderSettledAtom(environmentId));
    const pages = get(olderSettledThreads.pagesAtom(olderScope(environmentId), MAX_OLDER_PAGES));
    const phase = get(environmentPresentations.connectionPhaseAtom(environmentId));
    const { rows, status: olderStatus } = resolveOlderThreads<ActivityThread>({
      olderCount:
        older === null ? null : [...older.counts.values()].reduce((sum, count) => sum + count, 0),
      pages: { rows: pages.reads.flatMap((page) => page.threads), status: pages.status },
      kept: olderRows.get(environmentId),
      reachable: phase === "connected" || phase === "connecting",
    });
    if (pages.status === "ready" && rows.length > 0) olderRows.set(environmentId, rows);
    if (olderStatus === "loading" || status === "ready") status = olderStatus;
    for (const thread of rows) add(environmentId, thread);
  }
  for (const thread of get(environmentThreadShells.quietThreadShellsAtom)) {
    add(thread.environmentId, thread.source);
  }

  const counts = new Map<string, number>();
  for (const day of dayByThread.values()) counts.set(day, (counts.get(day) ?? 0) + 1);
  const unchanged =
    previous.status === status &&
    previous.counts.size === counts.size &&
    [...counts].every(([day, count]) => previous.counts.get(day) === count);
  if (!unchanged) previous = { counts, status };
  return previous;
}).pipe(Atom.withLabel("web-thread-activity"));

export function useThreadActivity(): ThreadActivity {
  return useAtomValue(threadActivityAtom);
}

export function retryThreadActivity() {
  const catalog = appAtomRegistry.get(environmentCatalog.catalogValueAtom);
  for (const environmentId of enabledEnvironmentIds(catalog)) {
    olderSettledThreads.retryPages(appAtomRegistry, olderScope(environmentId), MAX_OLDER_PAGES);
  }
}
