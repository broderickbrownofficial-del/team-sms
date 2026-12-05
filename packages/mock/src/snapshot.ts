import type { Partition } from "./seed";
import { zeroStats } from "./seed";

/** v4: one-workspace-per-user + empty seed (old demo snapshots are discarded). */
export const SNAPSHOT_KEY = "preview-snapshot-v4";

/** Re-attach the stats builder to a partition restored from localStorage. */
export function rebuildPartitionStats(partition: Partition): void {
  partition.adminStats = zeroStats(partition.workspace);
}
