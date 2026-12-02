import type {
  AccessLevel,
  ConnectionStatus,
  Employee,
  EmployeeStatus,
  GrantStatus,
  SystemRole,
  TaskStatus,
} from "./types";

export const ACCESS_LEVEL_INFO: Record<
  AccessLevel,
  { label: string; shortLabel: string; description: string; rank: number; tone: "off" | "info" | "ok" | "warn" | "bad" }
> = {
  NO_ACCESS: {
    label: "No Access",
    shortLabel: "No Access",
    description: "No account or permissions are assigned in this tool.",
    rank: 0,
    tone: "off",
  },
  VIEW_ONLY: {
    label: "View Only",
    shortLabel: "View Only",
    description: "Can view information but cannot make operational changes.",
    rank: 1,
    tone: "info",
  },
  STANDARD: {
    label: "Standard Access",
    shortLabel: "Standard",
    description: "Normal day-to-day access required for this role.",
    rank: 2,
    tone: "ok",
  },
  ELEVATED: {
    label: "Elevated Access",
    shortLabel: "Elevated",
    description: "Additional capabilities beyond normal user access.",
    rank: 3,
    tone: "warn",
  },
  ADMIN: {
    label: "Admin",
    shortLabel: "Admin",
    description: "Can configure important parts of the service and may manage users.",
    rank: 4,
    tone: "bad",
  },
};

export const SYSTEM_ROLE_INFO: Record<
  SystemRole,
  { label: string; shortLabel: string; description: string; badgeTone: "brand" | "ok" | "info" | "warn" | "off" }
> = {
  GLOBAL_ADMIN: {
    label: "Global Admin",
    shortLabel: "Global Admin",
    description:
      "Full control over system configuration, administrators, tools, integrations, security settings, and sensitive approvals.",
    badgeTone: "brand",
  },
  HR_ADMIN: {
    label: "P&C / HR Admin",
    shortLabel: "P&C Admin",
    description:
      "Manages people, onboarding, role changes, offboarding, and confidential HR documents without needing technical API access.",
    badgeTone: "ok",
  },
  TOOL_ADMIN: {
    label: "Tool Admin",
    shortLabel: "Tool Admin",
    description:
      "Administers assigned SaaS tools, completes manual provisioning tasks, approves tool access, and tests integrations.",
    badgeTone: "info",
  },
  MANAGER: {
    label: "Manager",
    shortLabel: "Manager",
    description:
      "Views direct reports, requests additional team access, and approves team-level access where policy permits.",
    badgeTone: "warn",
  },
  VIEWER: {
    label: "Viewer / Auditor",
    shortLabel: "Viewer / Auditor",
    description: "Read-only inspection of authorised access records, reviews, and the complete audit trail.",
    badgeTone: "off",
  },
};

export const GRANT_STATUS_INFO: Record<
  GrantStatus,
  { label: string; symbol: string; tone: "ok" | "warn" | "bad" | "info" | "off" }
> = {
  ACTIVE: { label: "Active", symbol: "✓", tone: "ok" },
  SCHEDULED: { label: "Scheduled", symbol: "🗓", tone: "info" },
  PENDING_APPROVAL: { label: "Pending Approval", symbol: "⏳", tone: "warn" },
  PROVISIONING: { label: "Provisioning", symbol: "↻", tone: "info" },
  AWAITING_MANUAL: { label: "Manual Setup Needed", symbol: "⏳", tone: "warn" },
  FAILED: { label: "Provisioning Failed", symbol: "✕", tone: "bad" },
  NOT_CONNECTED: { label: "Not Connected", symbol: "⚠", tone: "warn" },
  REJECTED: { label: "Rejected", symbol: "✕", tone: "bad" },
  REMOVAL_SCHEDULED: { label: "Removal Scheduled", symbol: "🗓", tone: "warn" },
  REMOVAL_PENDING: { label: "Manual Removal Needed", symbol: "⏳", tone: "warn" },
  REMOVED: { label: "Removed", symbol: "—", tone: "off" },
};

export const EMPLOYEE_STATUS_INFO: Record<
  EmployeeStatus,
  { label: string; symbol: string; tone: "ok" | "info" | "warn" | "off" }
> = {
  ACTIVE: { label: "Active", symbol: "✓", tone: "ok" },
  UPCOMING: { label: "Starting Soon", symbol: "🗓", tone: "info" },
  LEAVING: { label: "Leaving", symbol: "⏳", tone: "warn" },
  FORMER: { label: "Former Employee", symbol: "—", tone: "off" },
  DRAFT: { label: "Draft", symbol: "◦", tone: "off" },
};

export const CONNECTION_STATUS_INFO: Record<
  ConnectionStatus,
  { label: string; symbol: string; tone: "ok" | "warn" | "bad" | "info" | "off" }
> = {
  CONNECTED: { label: "Connected", symbol: "✓", tone: "ok" },
  NEEDS_ATTENTION: { label: "Needs Attention", symbol: "⚠", tone: "warn" },
  AUTH_EXPIRED: { label: "Authentication Expired", symbol: "⚠", tone: "bad" },
  CONNECTION_ERROR: { label: "Connection Error", symbol: "✕", tone: "bad" },
  MANUAL_ONLY: { label: "Manual Only", symbol: "•", tone: "info" },
  NOT_CONFIGURED: { label: "Not Configured", symbol: "—", tone: "off" },
};

export const TASK_STATUS_INFO: Record<
  TaskStatus,
  { label: string; symbol: string; tone: "ok" | "warn" | "bad" | "info" | "off" }
> = {
  TODO: { label: "To Do", symbol: "⏳", tone: "warn" },
  IN_PROGRESS: { label: "In Progress", symbol: "↻", tone: "info" },
  BLOCKED: { label: "Blocked", symbol: "⚠", tone: "bad" },
  COMPLETED: { label: "Completed", symbol: "✓", tone: "ok" },
  CANCELLED: { label: "Cancelled", symbol: "—", tone: "off" },
};

export const TECHNICAL_CONCEPTS: Record<string, { term: string; explanation: string }> = {
  SCIM: {
    term: "SCIM",
    explanation: "Automatically creates, updates and disables employee accounts.",
  },
  SSO: {
    term: "SSO",
    explanation: "Lets employees sign in using their company identity.",
  },
  OAUTH: {
    term: "OAuth",
    explanation: "Connects Access Hub securely to another service without sharing the administrator’s password.",
  },
  API_TOKEN: {
    term: "API Token",
    explanation: "A secret credential used by Access Hub to communicate with a provider.",
  },
  MANUAL: {
    term: "Manual Provisioning",
    explanation: "An administrator completes this access change manually.",
  },
};

export function fullName(emp: Pick<Employee, "firstName" | "lastName">): string {
  return `${emp.firstName} ${emp.lastName}`.trim();
}

export function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Dynamic time-of-day greeting using first name.
 * Never hard-codes a single user name.
 */
export function buildGreeting(userFullName: string, hour?: number): string {
  const firstName = userFullName.trim().split(/\s+/)[0] || "there";
  const h = typeof hour === "number" ? hour : 9;
  if (h < 12) return `Good morning, ${firstName}`;
  if (h < 18) return `Good afternoon, ${firstName}`;
  return `Good evening, ${firstName}`;
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const datePart = d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
  });
  const timePart = d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${datePart} · ${timePart}`;
}
