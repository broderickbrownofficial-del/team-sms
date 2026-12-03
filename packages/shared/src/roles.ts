export const Role = {
  OWNER: "OWNER",
  ADMIN: "ADMIN",
  AGENT: "AGENT",
} as const;

export type Role = (typeof Role)[keyof typeof Role];

export type Permission =
  | "inbox.use"
  | "compose.use"
  | "contacts.view"
  | "contacts.edit"
  | "contacts.export"
  | "bulk.send"
  | "bulk.manage"
  | "channels.manage"
  | "templates.manage"
  | "followups.manage"
  | "settings.manage"
  | "team.manage"
  | "team.admins.manage"
  | "admin.view"
  | "api.manage"
  | "audit.view"
  | "workspace.delete";

const AGENT_PERMS: Permission[] = [
  "inbox.use",
  "compose.use",
  "contacts.view",
  "contacts.edit",
  "followups.manage",
];

const ADMIN_PERMS: Permission[] = [
  ...AGENT_PERMS,
  "contacts.export",
  "bulk.send",
  "bulk.manage",
  "channels.manage",
  "templates.manage",
  "settings.manage",
  "team.manage",
  "admin.view",
  "api.manage",
  "audit.view",
];

const OWNER_PERMS: Permission[] = [...ADMIN_PERMS, "team.admins.manage", "workspace.delete"];

export const rolePermissions: Record<Role, Permission[]> = {
  OWNER: OWNER_PERMS,
  ADMIN: ADMIN_PERMS,
  AGENT: AGENT_PERMS,
};

/** Permission check per action, not only per page. */
export function can(role: Role, permission: Permission): boolean {
  return rolePermissions[role]?.includes(permission) ?? false;
}
