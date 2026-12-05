import type { User, WorkspaceProvider } from "@sms/shared";
import type { Partition } from "./seed";
import { buildAdminStats, WS_DEFS } from "./seed";

export const SNAPSHOT_KEY = "preview-snapshot-v3";

/** Re-attach the stats builder to a partition restored from localStorage. */
export function rebuildPartitionStats(partition: Partition, users: User[]): void {
  const def =
    WS_DEFS.find((d) => d.id === partition.workspace.id) ?? {
      id: partition.workspace.id,
      name: partition.workspace.name,
      number: partition.workspace.number,
      provider: partition.workspace.provider as WorkspaceProvider,
      registrationStatus: partition.workspace.registrationStatus,
      bulkService: partition.workspace.bulkService ?? null,
      contacts: 0,
      conversations: 0,
      listNames: [],
      templates: 0,
      campaigns: 0,
      notes: 0,
      followUps: 0,
      chatLines: 0,
    };
  partition.adminStats = buildAdminStats(
    def,
    partition.workspace,
    partition.conversations,
    partition.messages,
    partition.contacts,
    partition.bulkRecipients,
    partition.bulkJobs,
    users,
  );
}
