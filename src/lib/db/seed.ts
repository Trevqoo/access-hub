import type { AppUser, Database } from "@/lib/domain/types";

/**
 * Creates a pristine, empty workspace database for a newly registered company.
 * Contains zero residual demo employees, tools, approvals, tasks, or audit entries.
 */
export function createEmptyAccessHubDatabase(params: {
  companyName: string;
  workEmailDomain?: string;
  logoUrl?: string | null;
  brandColor?: string;
  adminUser: AppUser;
}): Database {
  const now = new Date().toISOString();
  return {
    schemaVersion: 2,
    seededAt: now,
    requestSeq: 1000,
    users: [params.adminUser],
    employees: [],
    profiles: [
      {
        id: "prof-all-employees",
        name: "All Employees (Baseline)",
        department: null,
        jobRole: null,
        description:
          "Default company-wide baseline access profile automatically included for every new joiner.",
        entries: [],
        version: 1,
        createdAt: now,
        updatedAt: now,
        updatedById: params.adminUser.id,
        lastReviewedAt: now.slice(0, 10),
      },
    ],
    tools: [],
    grants: [],
    jobs: [],
    approvals: [],
    tasks: [],
    audit: [
      {
        id: `aud_init_${Date.now().toString(36)}`,
        at: now,
        actorId: params.adminUser.id,
        actorName: params.adminUser.name,
        actorRole: params.adminUser.role,
        action: "Workspace Initialized",
        targetType: "SYSTEM",
        targetId: null,
        targetLabel: params.companyName,
        toolId: null,
        toolName: null,
        result: "INFO",
        reason: "New multi-tenant company workspace created.",
        details: { newValue: params.companyName },
      },
    ],
    notifications: [],
    outbox: [],
    documents: [],
    reviews: [],
    settings: {
      companyName: params.companyName,
      workEmailDomain: params.workEmailDomain?.trim() || "",
      logoUrl: params.logoUrl ?? null,
      brandColor: params.brandColor || "#0e7490",
      viewerDocumentPolicy: "METADATA",
      requireSeparationOfDuties: true,
      adminAlwaysRequiresApproval: true,
      day7ReviewEnabled: true,
      sessionTimeoutHours: 12,
      notifyByEmail: true,
    },
  };
}
