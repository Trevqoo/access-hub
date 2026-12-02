import path from "node:path";
import { NetlifyDB } from "@netlify/database-dev";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SAAS_CATALOGUE, searchCatalogue } from "@/lib/catalogue";
import { createEmptyAccessHubDatabase } from "@/lib/db/seed";
import type { AppUser, Database } from "@/lib/domain/types";
import {
  applyRoleChange,
  buildReplacementSpec,
  computeRoleChangeDiff,
  executeOffboarding,
  resolveRecommendedAccess,
  startEmployeeOnboarding,
} from "@/lib/lifecycle/engine";
import {
  canAddNewTool,
  canCreateEmployee,
  canManageSecuritySettings,
  canManageSystemAdmins,
  canRotateOrDisconnectSecrets,
  canViewEmployee,
  canViewEmployeeDocuments,
} from "@/lib/rbac/permissions";
import {
  getDecryptedWorkspaceSecret,
  maskSecretValue,
  rotateWorkspaceSecret,
  scrubAuditDetails,
  storeWorkspaceSecret,
} from "@/lib/security/vault";
import { dispatchAccessHubAction, loadWorkspaceBundle } from "@/lib/server/access-hub-service";
import {
  acceptWorkspaceInvitation,
  createWorkspaceInvitation,
  getAuthenticatedContextFromToken,
  loginWithPassword,
  logoutByToken,
  signupWorkspaceAndAdmin,
} from "@/lib/server/auth";
import {
  closeDbPoolForTests,
  setTestConnectionStringOverride,
} from "@/lib/server/pg";

let pgDev: NetlifyDB;

beforeAll(async () => {
  pgDev = new NetlifyDB();
  const connStr = await pgDev.start();
  await pgDev.applyMigrations(path.resolve(process.cwd(), "netlify/database/migrations"));
  setTestConnectionStringOverride(connStr);
}, 30000);

afterAll(async () => {
  await closeDbPoolForTests();
  if (pgDev) {
    await pgDev.stop();
  }
});

function buildTestUsers(): {
  globalAdmin: AppUser;
  hrAdmin: AppUser;
  toolAdmin: AppUser;
  manager: AppUser;
  viewer: AppUser;
} {
  const now = new Date().toISOString();
  return {
    globalAdmin: {
      id: "u-ga",
      name: "Jordan Taylor",
      email: "jordan@acme.test",
      title: "Head of IT",
      avatarUrl: null,
      role: "GLOBAL_ADMIN",
      status: "ACTIVE",
      isPrimaryGlobalAdmin: true,
      lastLoginAt: now,
      addedById: null,
      addedAt: now,
      employeeId: null,
    },
    hrAdmin: {
      id: "u-hr",
      name: "Alex Rivera",
      email: "alex@acme.test",
      title: "People Partner",
      avatarUrl: null,
      role: "HR_ADMIN",
      status: "ACTIVE",
      isPrimaryGlobalAdmin: false,
      lastLoginAt: now,
      addedById: "u-ga",
      addedAt: now,
      employeeId: null,
    },
    toolAdmin: {
      id: "u-ta",
      name: "Sam Patel",
      email: "sam@acme.test",
      title: "IT Ops",
      avatarUrl: null,
      role: "TOOL_ADMIN",
      status: "ACTIVE",
      isPrimaryGlobalAdmin: false,
      lastLoginAt: now,
      addedById: "u-ga",
      addedAt: now,
      employeeId: null,
    },
    manager: {
      id: "u-mgr",
      name: "Chris Lee",
      email: "chris@acme.test",
      title: "VP Sales",
      avatarUrl: null,
      role: "MANAGER",
      status: "ACTIVE",
      isPrimaryGlobalAdmin: false,
      lastLoginAt: now,
      addedById: "u-ga",
      addedAt: now,
      employeeId: "emp-mgr",
    },
    viewer: {
      id: "u-vw",
      name: "Pat Quinn",
      email: "pat@acme.test",
      title: "Auditor",
      avatarUrl: null,
      role: "VIEWER",
      status: "ACTIVE",
      isPrimaryGlobalAdmin: false,
      lastLoginAt: now,
      addedById: "u-ga",
      addedAt: now,
      employeeId: null,
    },
  };
}

describe("Access Hub — Multi-Tenant SaaS & Lifecycle Suite", () => {
  it("1. initializes an empty clean-slate workspace database with zero residual data", () => {
    const { globalAdmin } = buildTestUsers();
    const db = createEmptyAccessHubDatabase({
      companyName: "Acme Corp",
      workEmailDomain: "acme.test",
      adminUser: globalAdmin,
    });

    expect(db.employees).toHaveLength(0);
    expect(db.tools).toHaveLength(0);
    expect(db.grants).toHaveLength(0);
    expect(db.approvals).toHaveLength(0);
    expect(db.tasks).toHaveLength(0);
    expect(db.settings.companyName).toBe("Acme Corp");
    expect(JSON.stringify(db).toLowerCase()).not.toContain("legacy-vendor");
  });

  it("2. supports multi-tenant signup, login, invitations, vault encryption, and strict workspace isolation in PostgreSQL", async () => {
    const signupA = await signupWorkspaceAndAdmin({
      companyName: "Northwind Labs",
      workEmailDomain: "northwind.io",
      name: "Alice Martin",
      title: "CTO",
      email: "alice@northwind.io",
      password: "StrongPassword!123",
    });
    expect(signupA.ok).toBe(true);
    expect(signupA.sessionToken).toBeTruthy();

    const signupB = await signupWorkspaceAndAdmin({
      companyName: "BlueSky Retail",
      workEmailDomain: "bluesky.co",
      name: "Bob Chen",
      title: "Head of IT",
      email: "bob@bluesky.co",
      password: "AnotherStrongPassword!123",
    });
    expect(signupB.ok).toBe(true);
    expect(signupB.sessionToken).toBeTruthy();

    // Verify authenticated contexts are distinct
    const ctxA = await getAuthenticatedContextFromToken(signupA.sessionToken);
    const ctxB = await getAuthenticatedContextFromToken(signupB.sessionToken);
    expect(ctxA?.workspace.id).not.toBe(ctxB?.workspace.id);
    expect(ctxA?.workspace.name).toBe("Northwind Labs");
    expect(ctxB?.workspace.name).toBe("BlueSky Retail");

    // Wrong password rejected
    const badLogin = await loginWithPassword({
      email: "alice@northwind.io",
      password: "WrongPassword!",
    });
    expect(badLogin.ok).toBe(false);

    // Add tool & employee strictly inside Workspace A
    const addToolRes = await dispatchAccessHubAction(ctxA!, "addCatalogueTool", [
      {
        catalogueId: "slack",
        accessMode: "AUTOMATIC",
        provisioning: "CONNECTOR",
        connectionMethod: "SCIM",
        primaryAdminId: ctxA!.user.id,
        backupAdminIds: [],
        approverIds: [ctxA!.user.id],
        approvalPolicy: "ANY_ONE",
        secretToken: "xoxb-secret-token-9988",
        purchasedSeats: 50,
      },
    ]);
    expect(addToolRes.result.ok).toBe(true);

    // Encrypted secret is stored & decryptable only for Workspace A
    const decryptedA = await getDecryptedWorkspaceSecret(ctxA!.workspace.id, "slack");
    const decryptedB = await getDecryptedWorkspaceSecret(ctxB!.workspace.id, "slack");
    expect(decryptedA).toBe("xoxb-secret-token-9988");
    expect(decryptedB).toBeNull();

    // Workspace A onboarding does not leak into Workspace B
    const addEmpRes = await dispatchAccessHubAction(ctxA!, "createAndOnboardEmployee", [
      {
        firstName: "Elena",
        lastName: "Vance",
        email: "elena@northwind.io",
        department: "Engineering",
        jobRole: "Backend Engineer",
        managerId: null,
        location: "Remote (EU)",
        startDate: new Date().toISOString().slice(0, 10),
        requestedTools: [{ toolId: "slack", level: "STANDARD" }],
      },
    ]);
    expect(addEmpRes.result.ok).toBe(true);

    const bundleA = await loadWorkspaceBundle(ctxA!);
    const bundleB = await loadWorkspaceBundle(ctxB!);
    expect(bundleA.db.tools).toHaveLength(1);
    expect(bundleA.db.employees).toHaveLength(1);
    expect(bundleB.db.tools).toHaveLength(0);
    expect(bundleB.db.employees).toHaveLength(0);

    // Invitation flow inside Workspace A
    const inv = await createWorkspaceInvitation({
      workspaceId: ctxA!.workspace.id,
      invitedById: ctxA!.user.id,
      email: "carol@northwind.io",
      name: "Carol Diaz",
      title: "HR Lead",
      role: "HR_ADMIN",
    });
    expect(inv.ok).toBe(true);
    expect(inv.inviteToken).toBeTruthy();

    const accepted = await acceptWorkspaceInvitation({
      token: inv.inviteToken!,
      name: "Carol Diaz",
      password: "CarolPassword!456",
    });
    expect(accepted.ok).toBe(true);
    const ctxCarol = await getAuthenticatedContextFromToken(accepted.sessionToken);
    expect(ctxCarol?.workspace.id).toBe(ctxA!.workspace.id);
    expect(ctxCarol?.user.role).toBe("HR_ADMIN");

    // Logout invalidates session token
    await logoutByToken(accepted.sessionToken);
    const afterLogout = await getAuthenticatedContextFromToken(accepted.sessionToken);
    expect(afterLogout).toBeNull();
  });

  it("3. enforces RBAC permissions, Vault masking/scrubbing, and SaaS catalogue search", async () => {
    const users = buildTestUsers();
    const db = createEmptyAccessHubDatabase({
      companyName: "TestOrg",
      adminUser: users.globalAdmin,
    });

    expect(canManageSystemAdmins(users.globalAdmin)).toBe(true);
    expect(canManageSecuritySettings(users.globalAdmin)).toBe(true);
    expect(canRotateOrDisconnectSecrets(users.globalAdmin)).toBe(true);
    expect(canAddNewTool(users.globalAdmin)).toBe(true);

    expect(canCreateEmployee(users.hrAdmin)).toBe(true);
    expect(canViewEmployeeDocuments(users.hrAdmin, db.settings)).toBe(true);
    expect(canRotateOrDisconnectSecrets(users.hrAdmin)).toBe(false);
    expect(canManageSystemAdmins(users.hrAdmin)).toBe(false);

    expect(canViewEmployeeDocuments(users.toolAdmin, db.settings)).toBe(false);
    expect(canCreateEmployee(users.viewer)).toBe(false);

    const directReport = {
      id: "emp-1",
      firstName: "Sam",
      lastName: "Sales",
      email: "sam@acme.test",
      photoUrl: null,
      department: "Sales" as const,
      jobRole: "Account Executive",
      managerId: "emp-mgr",
      location: "Remote",
      startDate: "2026-01-01",
      endDate: null,
      status: "ACTIVE" as const,
      profileId: null,
      history: [],
      createdAt: new Date().toISOString(),
      createdById: null,
      replacementOfId: null,
      onboardingStartedAt: null,
      day7ReviewedAt: null,
      offboarding: null,
    };
    expect(canViewEmployee(users.manager, directReport)).toBe(true);

    // Mask & Scrub checks
    expect(maskSecretValue("sk_live_1234567890ABCD")).toBe("••••••••ABCD");
    const scrubbed = scrubAuditDetails({
      apiKey: "super-secret",
      reason: "Header Bearer abc.def.ghi",
    });
    expect(scrubbed.apiKey).toBe("[REDACTED]");
    expect(scrubbed.reason).toBe("Header [REDACTED]");

    // Catalogue check
    expect(SAAS_CATALOGUE.length).toBeGreaterThanOrEqual(80);
    expect(searchCatalogue("Slack")[0]?.entry.id).toBe("slack");

    // Vault rotation check against test DB
    const signup = await signupWorkspaceAndAdmin({
      companyName: "VaultCheck Inc",
      name: "V Admin",
      email: "v@vaultcheck.test",
      password: "VaultPassword!99",
    });
    const ctx = await getAuthenticatedContextFromToken(signup.sessionToken);
    await storeWorkspaceSecret(ctx!.workspace.id, "github", "ghp_initial9911");
    const rotated = await rotateWorkspaceSecret(ctx!.workspace.id, "github", "ghp_rotated4422");
    expect(rotated.credentialHint).toBe("••••••••4422");
    expect(await getDecryptedWorkspaceSecret(ctx!.workspace.id, "github")).toBe("ghp_rotated4422");
  });

  it("4. runs Joiner, Mover diff, Replacement baseline, and Leaver offboarding deterministically", () => {
    const users = buildTestUsers();
    const db: Database = createEmptyAccessHubDatabase({
      companyName: "Lifecycle Inc",
      adminUser: users.globalAdmin,
    });
    const now = new Date().toISOString();

    db.tools.push({
      id: "google-workspace",
      catalogueId: "google-workspace",
      isCustom: false,
      name: "Google Workspace",
      vendor: "Google",
      category: "Cloud & Productivity",
      description: "Corporate email & identity",
      website: "https://workspace.google.com",
      documentationUrl: null,
      accessMode: "AUTOMATIC",
      provisioning: "CONNECTOR",
      approvalPolicy: "ANY_ONE",
      specificApproverId: null,
      allowManagerApproval: false,
      primaryAdminId: users.globalAdmin.id,
      backupAdminIds: [],
      approverIds: [users.globalAdmin.id],
      vendorRoleMap: { VIEW_ONLY: "Viewer", STANDARD: "Standard User", ELEVATED: "Groups Admin", ADMIN: "Super Admin" },
      capabilityOverrides: {},
      capabilityConfirmedById: users.globalAdmin.id,
      integration: {
        method: "OAUTH2",
        status: "CONNECTED",
        mode: "DEMO",
        scenario: "HEALTHY",
        connectedById: users.globalAdmin.id,
        connectedAt: now,
        lastCheckAt: now,
        lastSuccessAt: now,
        lastError: null,
        credentialHint: "••••1234",
        credentialRotatedAt: now,
        apiUrl: "https://admin.googleapis.com",
        scopes: [],
      },
      supportsOwnershipTransfer: true,
      purchasedSeats: 50,
      manualInstructions: "Invite in Google Admin",
      lastReviewedAt: now.slice(0, 10),
      nextReviewAt: null,
      createdAt: now,
      createdById: users.globalAdmin.id,
      archived: false,
    });

    db.profiles.push({
      id: "prof-eng",
      name: "Engineering Standard",
      department: "Engineering",
      jobRole: "Backend Engineer",
      description: "Engineering access",
      entries: [{ toolId: "google-workspace", level: "STANDARD", vendorRole: "Standard User" }],
      version: 1,
      createdAt: now,
      updatedAt: now,
      updatedById: users.globalAdmin.id,
      lastReviewedAt: now.slice(0, 10),
    });

    const emp = {
      id: "emp-dev",
      firstName: "Dana",
      lastName: "Park",
      email: "dana@lifecycle.test",
      photoUrl: null,
      department: "Engineering" as const,
      jobRole: "Backend Engineer",
      managerId: null,
      location: "Remote",
      startDate: now.slice(0, 10),
      endDate: null,
      status: "ACTIVE" as const,
      profileId: "prof-eng",
      history: [],
      createdAt: now,
      createdById: users.hrAdmin.id,
      replacementOfId: null,
      onboardingStartedAt: now,
      day7ReviewedAt: null,
      offboarding: null,
    };
    db.employees.push(emp);

    const recs = resolveRecommendedAccess(db, "Engineering", "Backend Engineer");
    expect(recs.items).toHaveLength(1);

    const joinSummary = startEmployeeOnboarding(
      db,
      emp.id,
      recs.items.map((i) => ({ toolId: i.toolId, level: i.level, vendorRole: i.vendorRole })),
      users.hrAdmin
    );
    expect(joinSummary.automaticCount).toBe(1);
    expect(db.grants[0].status).toBe("ACTIVE");

    // Mover diff
    const diff = computeRoleChangeDiff(db, emp, "Sales", "Account Executive");
    expect(diff.removals.length).toBeGreaterThanOrEqual(1);
    applyRoleChange(db, emp.id, "Sales", "Account Executive", null, {}, users.hrAdmin);
    expect(emp.department).toBe("Sales");

    // Replacement strips personal exceptions
    const repSpec = buildReplacementSpec(db, emp.id);
    expect(repSpec.department).toBe("Sales");

    // Offboarding
    executeOffboarding(
      db,
      emp.id,
      { effectiveDate: now.slice(0, 10), effectiveTime: "18:00", ownershipRecipientId: null },
      users.hrAdmin
    );
    expect(emp.status).toBe("FORMER");
    expect(db.grants.filter((g) => g.employeeId === emp.id && g.status === "ACTIVE")).toHaveLength(0);
  });
});
