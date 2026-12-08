import type { Partition } from "./seed";
import { zeroStats } from "./seed";

/** v5: empty seed (no demo channel/number) — old preview snapshots are discarded. */
export const SNAPSHOT_KEY = "preview-snapshot-v5";

/** Re-attach the stats builder to a partition restored from localStorage. */
export function rebuildPartitionStats(partition: Partition): void {
  partition.adminStats = zeroStats(partition.workspace);
}
