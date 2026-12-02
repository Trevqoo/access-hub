import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createEmptyAccessHubDatabase } from "@/lib/db/seed";
import type { ApprovalPolicy, AppUser, Database } from "@/lib/domain/types";
import { decideApproval } from "@/lib/lifecycle/engine";
import { evaluateApprovalPermission } from "@/lib/rbac/permissions";
import { AddCatalogueToolSchema } from "@/lib/validation/schemas";

const SUPPORTED_POLICIES: ApprovalPolicy[] = [
  "ANY_ONE",
  "SPECIFIC",
  "SPECIFIC_ADMIN",
  "TWO_APPROVALS",
  "TWO_APPROVERS",
  "MANAGER_AND_TOOL_ADMIN",
  "MANAGER_AND_ADMIN",
  "GLOBAL_ADMIN_ONLY",
];

function buildApprovalScenario(policy: ApprovalPolicy) {
  const now = new Date().toISOString();
  const globalAdmin: AppUser = {
    id: "u-ga",
    name: "Global Admin",
    email: "ga@test.io",
    title: "Head of IT",
    avatarUrl: null,
    role: "GLOBAL_ADMIN",
    status: "ACTIVE",
    isPrimaryGlobalAdmin: true,
    lastLoginAt: now,
    addedById: null,
    addedAt: now,
    employeeId: null,
  };
  const financeAdmin: AppUser = {
    id: "u-fin",
    name: "Finance Admin",
    email: "fin@test.io",
    title: "Head of Finance",
    avatarUrl: null,
    role: "TOOL_ADMIN",
    status: "ACTIVE",
    isPrimaryGlobalAdmin: false,
    lastLoginAt: now,
    addedById: "u-ga",
    addedAt: now,
    employeeId: null,
  };
  const managerUser: AppUser = {
    id: "u-mgr",
    name: "Sales Manager",
    email: "mgr@test.io",
    title: "VP Sales",
    avatarUrl: null,
    role: "MANAGER",
    status: "ACTIVE",
    isPrimaryGlobalAdmin: false,
    lastLoginAt: now,
    addedById: "u-ga",
    addedAt: now,
    employeeId: "emp-mgr",
  };

  const db: Database = createEmptyAccessHubDatabase({
    companyName: "AuditOrg",
    adminUser: globalAdmin,
  });
  db.users.push(financeAdmin, managerUser);

  db.employees.push({
    id: "emp-rep",
    firstName: "Rep",
    lastName: "One",
    email: "rep@test.io",
    photoUrl: null,
    department: "Sales",
    jobRole: "Account Executive",
    managerId: "emp-mgr",
    location: "Remote",
    startDate: "2026-01-01",
    endDate: null,
    status: "ACTIVE",
    profileId: null,
    history: [],
    createdAt: now,
    createdById: "u-ga",
    replacementOfId: null,
    onboardingStartedAt: now,
    day7ReviewedAt: now,
    offboarding: null,
  });

  db.tools.push({
    id: "stripe",
    catalogueId: "stripe",
    isCustom: false,
    name: "Stripe",
    vendor: "Stripe",
    category: "Payments & Finance",
    description: "Payments",
    website: "https://stripe.com",
    documentationUrl: null,
    accessMode: "APPROVAL_REQUIRED",
    provisioning: "CONNECTOR",
    approvalPolicy: policy,
    specificApproverId: financeAdmin.id,
    allowManagerApproval: true,
    primaryAdminId: financeAdmin.id,
    backupAdminIds: [globalAdmin.id],
    approverIds: [financeAdmin.id, globalAdmin.id],
    vendorRoleMap: { VIEW_ONLY: "View", STANDARD: "Support", ELEVATED: "Analyst", ADMIN: "Admin" },
    capabilityOverrides: {},
    capabilityConfirmedById: globalAdmin.id,
    integration: {
      method: "API_TOKEN",
      status: "CONNECTED",
      mode: "DEMO",
      scenario: "HEALTHY",
      connectedById: globalAdmin.id,
      connectedAt: now,
      lastCheckAt: now,
      lastSuccessAt: now,
      lastError: null,
      credentialHint: "••••9999",
      credentialRotatedAt: now,
      apiUrl: "https://api.stripe.com",
      scopes: [],
    },
    supportsOwnershipTransfer: false,
    purchasedSeats: 10,
    manualInstructions: "Assign in Stripe",
    lastReviewedAt: now.slice(0, 10),
    nextReviewAt: null,
    createdAt: now,
    createdById: globalAdmin.id,
    archived: false,
  });

  db.grants.push({
    id: "grt-1",
    employeeId: "emp-rep",
    toolId: "stripe",
    level: "ELEVATED",
    vendorRole: "Analyst",
    status: "PENDING_APPROVAL",
    source: "MANAGER_REQUEST",
    reasonLabel: "Reporting access",
    profileId: null,
    exception: null,
    baseLevel: null,
    requestId: "REQ-1001",
    createdAt: now,
    updatedAt: now,
    activatedAt: null,
    removedAt: null,
    scheduledFor: null,
    lastUsedAt: null,
    pendingLevel: null,
  });

  db.approvals.push({
    id: "apr-1",
    requestId: "REQ-1001",
    grantId: "grt-1",
    employeeId: "emp-rep",
    toolId: "stripe",
    level: "ELEVATED",
    vendorRole: "Analyst",
    changeType: "GRANT",
    reason: "Quarter close",
    requestedById: managerUser.id,
    requestedAt: now,
    policy,
    status: "PENDING",
    decisions: [],
    decidedAt: null,
  });

  return {
    db,
    globalAdmin,
    financeAdmin,
    managerUser,
    approval: db.approvals[0],
    tool: db.tools[0],
    employee: db.employees[0],
  };
}

describe("Logic audit — approval policies", () => {
  it("A1. every policy offered in the Tool settings UI is accepted by the server schema", () => {
    const src = readFileSync(
      path.resolve(__dirname, "../components/tools/tool-detail-client.tsx"),
      "utf8"
    );
    const start = src.indexOf("Approval Policy");
    const block = src.slice(start, src.indexOf("</select>", start));
    const offered = Array.from(block.matchAll(/<option value="([A-Z_]+)"/g)).map((m) => m[1]);

    expect(offered.length).toBeGreaterThan(0);
    for (const value of offered) {
      expect(SUPPORTED_POLICIES).toContain(value);
      expect(AddCatalogueToolSchema.shape.approvalPolicy.safeParse(value).success).toBe(true);
    }
  });

  it("A2. TWO_APPROVALS requires two distinct approvers before provisioning", () => {
    const { db, financeAdmin, globalAdmin, approval } = buildApprovalScenario("TWO_APPROVALS");
    const first = decideApproval(db, approval.id, "APPROVE", financeAdmin, "ok");
    expect(first.outcome).toBe("AWAITING_SECOND_APPROVAL");
    expect(approval.status).toBe("PENDING");

    expect(() =>
      decideApproval(db, approval.id, "APPROVE", financeAdmin, "duplicate")
    ).toThrow(/already recorded a decision/i);

    const second = decideApproval(db, approval.id, "APPROVE", globalAdmin, "verified");
    expect(second.outcome).toBe("APPROVED_MANUAL");
    expect(approval.status).toBe("APPROVED");
  });

  it("A3. MANAGER_AND_TOOL_ADMIN enforces Separation of Duties", () => {
    const { db, managerUser, financeAdmin, approval, tool, employee } = buildApprovalScenario(
      "MANAGER_AND_TOOL_ADMIN"
    );
    const mgrPerm = evaluateApprovalPermission(managerUser, approval, tool, employee, db.settings);
    expect(mgrPerm.allowed).toBe(false);

    const first = decideApproval(db, approval.id, "APPROVE", financeAdmin, "tool owner ok");
    expect(first.outcome).toBe("AWAITING_SECOND_APPROVAL");
  });
});
