import "server-only";
import {
  CAPABILITY_KEYS,
  getCatalogueEntry,
  type CapabilityKey,
  type CapabilityState,
  type ConnectionMethod,
} from "@/lib/catalogue";
import { getConnector } from "@/lib/connectors";
import { fullName } from "@/lib/domain/helpers";
import type {
  AccessGrant,
  AccessLevel,
  ApprovalPolicy,
  AppUser,
  Database,
  Department,
  DocumentKind,
  Employee,
  InvitationSummary,
  MockScenario,
  ProfileEntry,
  ReviewDecision,
  ReviewItem,
  ReviewType,
  SystemRole,
  TaskStatus,
  Tool,
  WorkspaceSummary,
} from "@/lib/domain/types";
import {
  appendAudit,
  applyRoleChange,
  classifyProvisioningBucket,
  convertFailedGrantToManualTask,
  decideApproval,
  executeOffboarding,
  executeOrQueueGrantProvisioning,
  findMatchingProfile,
  nextRequestId,
  pushNotification,
  retryFailedGrantProvisioning,
  revokeSingleGrant,
  startEmployeeOnboarding,
  uid,
} from "@/lib/lifecycle/engine";
import {
  canActOnTask,
  canAddNewTool,
  canConfigureToolSettings,
  canCreateEmployee,
  canDeleteCustomTool,
  canEditEmployee,
  canInitiateOffboarding,
  canInitiateOnboarding,
  canInitiateRoleChange,
  canManageAccessProfiles,
  canManageEmployeeDocuments,
  canManageSecuritySettings,
  canManageSystemAdmins,
  canRequestAdditionalAccess,
  canRotateOrDisconnectSecrets,
  canTestOrReconnectIntegration,
  canRunAccessReview,
} from "@/lib/rbac/permissions";
import {
  removeWorkspaceSecret,
  rotateWorkspaceSecret,
  storeWorkspaceSecret,
} from "@/lib/security/vault";
import {
  AddCatalogueToolSchema,
  AddCustomToolSchema,
  CreateEmployeeSchema,
  OffboardEmployeeSchema,
  RequestExceptionAccessSchema,
  RoleChangeSchema,
  UpdateWorkspaceBrandingSchema,
} from "@/lib/validation/schemas";
import {
  type AuthenticatedContext,
  listWorkspaceInvitations,
  listWorkspaceUsers,
} from "@/lib/server/auth";
import { queryRows, type QueryExecutor, withTransaction } from "@/lib/server/pg";

export interface WorkspaceBundle {
  db: Database;
  currentUser: AppUser;
  workspace: WorkspaceSummary;
  invitations: InvitationSummary[];
  revision: number;
}

export interface ActionResult<T = undefined> {
  ok: boolean;
  message: string;
  data?: T;
}

function hydrateDbWithSqlUsersAndWorkspace(
  db: Database,
  users: AppUser[],
  workspace: WorkspaceSummary
): Database {
  db.users = users;
  db.settings.companyName = workspace.name;
  db.settings.workEmailDomain = workspace.workEmailDomain;
  db.settings.logoUrl = workspace.logoUrl;
  db.settings.brandColor = workspace.brandColor;
  return db;
}

export async function loadWorkspaceBundle(
  ctx: AuthenticatedContext
): Promise<WorkspaceBundle> {
  const [dataRows, users, invitations] = await Promise.all([
    queryRows<{ data: Database; revision: number }>(
      `SELECT data, revision FROM workspace_data WHERE workspace_id = $1 LIMIT 1`,
      [ctx.workspace.id]
    ),
    listWorkspaceUsers(ctx.workspace.id),
    listWorkspaceInvitations(ctx.workspace.id),
  ]);

  if (dataRows.length === 0) {
    throw new Error("Workspace state not found.");
  }

  const db = hydrateDbWithSqlUsersAndWorkspace(
    dataRows[0].data,
    users,
    ctx.workspace
  );

  return {
    db,
    currentUser: ctx.user,
    workspace: ctx.workspace,
    invitations,
    revision: Number(dataRows[0].revision || 1),
  };
}

async function mapSqlUsersInTx(
  tx: QueryExecutor,
  workspaceId: string
): Promise<AppUser[]> {
  const res = await tx.query(
    `SELECT * FROM users WHERE workspace_id = $1 ORDER BY created_at ASC`,
    [workspaceId]
  );
  return res.rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    email: String(r.email),
    title: String(r.title || ""),
    avatarUrl: (r.avatar_url as string | null) ?? null,
    role: r.role as SystemRole,
    status: r.status as "ACTIVE" | "DISABLED",
    isPrimaryGlobalAdmin: Boolean(r.is_primary_global_admin),
    lastLoginAt: r.last_login_at ? new Date(String(r.last_login_at)).toISOString() : null,
    addedById: (r.added_by_id as string | null) ?? null,
    addedAt: new Date(String(r.created_at)).toISOString(),
    employeeId: (r.employee_id as string | null) ?? null,
  }));
}

async function runWorkspaceMutation<T>(
  ctx: AuthenticatedContext,
  mutator: (db: Database, tx: QueryExecutor) => Promise<ActionResult<T>> | ActionResult<T>
): Promise<{ result: ActionResult<T>; bundle: WorkspaceBundle }> {
  const out = await withTransaction(async (tx) => {
    const lockRes = await tx.query(
      `SELECT data, revision FROM workspace_data WHERE workspace_id = $1 FOR UPDATE`,
      [ctx.workspace.id]
    );
    if (lockRes.rows.length === 0) {
      throw new Error("Workspace data missing.");
    }
    const db = lockRes.rows[0].data as Database;
    const usersBefore = await mapSqlUsersInTx(tx, ctx.workspace.id);
    hydrateDbWithSqlUsersAndWorkspace(db, usersBefore, ctx.workspace);

    const actionResult = await mutator(db, tx);

    const wsRes = await tx.query(
      `SELECT id, name, slug, work_email_domain, logo_url, brand_color, created_at FROM workspaces WHERE id = $1 LIMIT 1`,
      [ctx.workspace.id]
    );
    const wsRow = wsRes.rows[0];
    const updatedWorkspace: WorkspaceSummary = wsRow
      ? {
          id: String(wsRow.id),
          name: String(wsRow.name),
          slug: String(wsRow.slug),
          workEmailDomain: String(wsRow.work_email_domain || ""),
          logoUrl: (wsRow.logo_url as string | null) ?? null,
          brandColor: String(wsRow.brand_color || "#0e7490"),
          createdAt: new Date(String(wsRow.created_at)).toISOString(),
        }
      : ctx.workspace;

    const usersAfter = await mapSqlUsersInTx(tx, ctx.workspace.id);
    hydrateDbWithSqlUsersAndWorkspace(db, usersAfter, updatedWorkspace);

    const upd = await tx.query(
      `UPDATE workspace_data
       SET data = $1::jsonb, revision = revision + 1, updated_at = NOW()
       WHERE workspace_id = $2
       RETURNING revision`,
      [JSON.stringify(db), ctx.workspace.id]
    );

    const newRevision = Number(upd.rows[0]?.revision || 1);
    return {
      result: actionResult,
      db,
      workspace: updatedWorkspace,
      revision: newRevision,
    };
  });

  const invitations = await listWorkspaceInvitations(ctx.workspace.id);
  const refreshedActor =
    out.db.users.find((u) => u.id === ctx.user.id) ?? ctx.user;

  return {
    result: out.result,
    bundle: {
      db: out.db,
      currentUser: refreshedActor,
      workspace: out.workspace,
      invitations,
      revision: out.revision,
    },
  };
}

export async function dispatchAccessHubAction(
  ctx: AuthenticatedContext,
  action: string,
  args: unknown[]
): Promise<{ result: ActionResult<unknown>; bundle: WorkspaceBundle }> {
  const actor = ctx.user;

  switch (action) {
    case "createAndOnboardEmployee": {
      if (!canCreateEmployee(actor) || !canInitiateOnboarding(actor)) {
        return {
          result: { ok: false, message: "You do not have permission to create or onboard employees." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const parsed = CreateEmployeeSchema.safeParse(args[0]);
      if (!parsed.success) {
        return {
          result: { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid employee information." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const input = parsed.data;
      return runWorkspaceMutation<{ employeeId: string }>(ctx, (db) => {
        if (db.employees.some((e) => e.email.toLowerCase() === input.email.toLowerCase())) {
          return { ok: false, message: `An employee with email ${input.email} already exists.` };
        }
        const now = new Date().toISOString();
        const isFuture = new Date(input.startDate).getTime() > Date.now();
        const matchedProfile = findMatchingProfile(db.profiles, input.department, input.jobRole);
        const newEmployee: Employee = {
          id: uid("emp"),
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email,
          photoUrl: input.photoUrl ?? null,
          department: input.department,
          jobRole: input.jobRole,
          managerId: input.managerId || null,
          location: input.location,
          startDate: input.startDate,
          endDate: null,
          status: isFuture ? "UPCOMING" : "ACTIVE",
          profileId: matchedProfile?.id ?? null,
          history: [
            {
              id: uid("hst"),
              at: now,
              kind: "HIRED",
              department: input.department,
              jobRole: input.jobRole,
              managerId: input.managerId || null,
              changedById: actor.id,
              note: input.replacementOfId
                ? `Created as replacement employee (${input.department} · ${input.jobRole}).`
                : `Employee created and onboarding started (${input.department} · ${input.jobRole}).`,
            },
          ],
          createdAt: now,
          createdById: actor.id,
          replacementOfId: input.replacementOfId ?? null,
          onboardingStartedAt: now,
          day7ReviewedAt: null,
          offboarding: null,
        };
        db.employees.unshift(newEmployee);
        db.documents.unshift({
          id: uid("doc"),
          employeeId: newEmployee.id,
          kind: "CONTRACT",
          fileName: `Employment_Contract_${newEmployee.firstName}_${newEmployee.lastName}.pdf`,
          mimeType: "application/pdf",
          sizeBytes: 394200,
          uploadedAt: now,
          uploadedById: actor.id,
          sample: false,
        });
        appendAudit(db, {
          actor,
          action: "Created Employee",
          targetType: "EMPLOYEE",
          targetId: newEmployee.id,
          targetLabel: fullName(newEmployee),
          result: "SUCCESS",
          reason: `${newEmployee.department} · ${newEmployee.jobRole} (Starts ${newEmployee.startDate})`,
          details: { newValue: `${newEmployee.email} · ${newEmployee.department} / ${newEmployee.jobRole}` },
        });
        const summary = startEmployeeOnboarding(
          db,
          newEmployee.id,
          input.requestedTools.map((t) => ({
            toolId: t.toolId,
            level: t.level,
            vendorRole: t.vendorRole ?? null,
            reasonLabel: t.reasonLabel,
          })),
          actor,
          { scheduleForStartDate: Boolean(input.scheduleForStartDate) }
        );
        return {
          ok: true,
          message: `Employee created and onboarding started (${summary.automaticCount} provisioned, ${summary.approvalCount} awaiting approval, ${summary.manualCount} manual task${summary.manualCount === 1 ? "" : "s"}).`,
          data: { employeeId: newEmployee.id },
        };
      });
    }

    case "applyEmployeeRoleChange": {
      if (!canInitiateRoleChange(actor)) {
        return {
          result: { ok: false, message: "You do not have permission to change employee roles." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const parsed = RoleChangeSchema.safeParse(args[0]);
      if (!parsed.success) {
        return {
          result: { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid role change data." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const input = parsed.data;
      return runWorkspaceMutation(ctx, (db) => {
        const out = applyRoleChange(
          db,
          input.employeeId,
          input.newDepartment,
          input.newJobRole,
          input.newManagerId,
          input.exceptionDecisions,
          actor
        );
        return {
          ok: true,
          message: `Role updated to ${input.newDepartment} · ${input.newJobRole} (${out.addedCount} added/upgraded, ${out.removedCount} removed/downgraded).`,
        };
      });
    }

    case "offboardEmployee": {
      if (!canInitiateOffboarding(actor)) {
        return {
          result: { ok: false, message: "You do not have permission to offboard employees." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const parsed = OffboardEmployeeSchema.safeParse(args[0]);
      if (!parsed.success) {
        return {
          result: { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid offboarding parameters." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const input = parsed.data;
      return runWorkspaceMutation(ctx, (db) => {
        const out = executeOffboarding(
          db,
          input.employeeId,
          {
            effectiveDate: input.effectiveDate,
            effectiveTime: input.effectiveTime,
            ownershipRecipientId: input.ownershipRecipientId,
          },
          actor
        );
        return {
          ok: true,
          message: `Offboarding completed (${out.disabledAutomatically} accounts disabled automatically, ${out.manualTasksCreated} manual removal tasks created, ${out.cancelledApprovals} pending requests cancelled).`,
        };
      });
    }

    case "completeDay7Review": {
      if (!canEditEmployee(actor)) {
        return {
          result: { ok: false, message: "You do not have permission to complete Day 7 reviews." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const employeeId = String(args[0] || "");
      const provisionMissingTools = Boolean(args[1]);
      return runWorkspaceMutation(ctx, (db) => {
        const emp = db.employees.find((e) => e.id === employeeId);
        if (!emp) return { ok: false, message: "Employee not found." };
        const now = new Date().toISOString();
        emp.day7ReviewedAt = now;
        if (provisionMissingTools) {
          const matched = findMatchingProfile(db.profiles, emp.department, emp.jobRole);
          if (matched) {
            startEmployeeOnboarding(
              db,
              emp.id,
              matched.entries.map((e) => ({
                toolId: e.toolId,
                level: e.level,
                vendorRole: e.vendorRole,
                reasonLabel: `Day 7 Review reconciliation (${matched.name})`,
              })),
              actor
            );
          }
        }
        appendAudit(db, {
          actor,
          action: "Completed Day 7 Access Review",
          targetType: "EMPLOYEE",
          targetId: emp.id,
          targetLabel: fullName(emp),
          result: "SUCCESS",
          reason: "Post-onboarding Day 7 verification",
          details: { newValue: `Reviewed at ${now.slice(0, 10)}` },
        });
        return { ok: true, message: `Day 7 Access Review completed for ${fullName(emp)}.` };
      });
    }

    case "requestAccessException": {
      const parsed = RequestExceptionAccessSchema.safeParse(args[0]);
      if (!parsed.success) {
        return {
          result: { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid access request." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const input = parsed.data;
      return runWorkspaceMutation(ctx, (db) => {
        const employee = db.employees.find((e) => e.id === input.employeeId);
        const tool = db.tools.find((t) => t.id === input.toolId && !t.archived);
        if (!employee || !tool) return { ok: false, message: "Employee or tool not found." };
        if (!canRequestAdditionalAccess(actor, employee)) {
          return { ok: false, message: "You do not have permission to request access for this employee." };
        }
        const now = new Date().toISOString();
        const requestId = nextRequestId(db);
        const vendorRole = tool.vendorRoleMap[input.level] ?? null;
        const existing = db.grants.find(
          (g) => g.employeeId === employee.id && g.toolId === tool.id && g.status !== "REMOVED"
        );
        const exceptionObj = {
          kind: input.kind,
          reason: input.reason,
          requestedById: actor.id,
          approvedById: actor.role === "GLOBAL_ADMIN" ? actor.id : null,
          expiresAt: input.expiresAt && input.expiresAt.trim().length > 0 ? input.expiresAt : null,
        };
        const { bucket } = classifyProvisioningBucket(
          tool,
          input.level,
          db.settings.adminAlwaysRequiresApproval
        );
        const needsApproval = bucket === "APPROVAL_REQUIRED" && actor.role !== "GLOBAL_ADMIN";

        let grant: AccessGrant;
        if (existing) {
          existing.baseLevel = existing.baseLevel ?? existing.level;
          existing.level = input.level;
          existing.vendorRole = vendorRole;
          existing.source =
            input.kind === "TEMPORARY"
              ? "TEMPORARY"
              : input.kind === "ADMIN_EXCEPTION"
                ? "ADMIN_EXCEPTION"
                : "MANAGER_REQUEST";
          existing.reasonLabel = `${input.kind === "TEMPORARY" ? "Temporary Access" : "Exception"} · ${input.reason}`;
          existing.exception = exceptionObj;
          existing.updatedAt = now;
          grant = existing;
        } else {
          grant = {
            id: uid("grt"),
            employeeId: employee.id,
            toolId: tool.id,
            level: input.level,
            vendorRole,
            status: "PROVISIONING",
            source:
              input.kind === "TEMPORARY"
                ? "TEMPORARY"
                : input.kind === "ADMIN_EXCEPTION"
                  ? "ADMIN_EXCEPTION"
                  : "MANAGER_REQUEST",
            reasonLabel: `${input.kind === "TEMPORARY" ? "Temporary Access" : "Exception"} · ${input.reason}`,
            profileId: null,
            exception: exceptionObj,
            baseLevel: null,
            requestId,
            createdAt: now,
            updatedAt: now,
            activatedAt: null,
            removedAt: null,
            scheduledFor: null,
            lastUsedAt: null,
            pendingLevel: null,
          };
          db.grants.push(grant);
        }

        if (needsApproval) {
          grant.status = "PENDING_APPROVAL";
          db.approvals.unshift({
            id: uid("apr"),
            requestId,
            grantId: grant.id,
            employeeId: employee.id,
            toolId: tool.id,
            level: grant.level,
            vendorRole: grant.vendorRole,
            changeType: "GRANT",
            reason: input.reason,
            requestedById: actor.id,
            requestedAt: now,
            policy: tool.approvalPolicy,
            status: "PENDING",
            decisions: [],
            decidedAt: null,
          });
          appendAudit(db, {
            actor,
            action: "Requested Exception Access",
            targetType: "EMPLOYEE",
            targetId: employee.id,
            targetLabel: fullName(employee),
            tool,
            result: "PENDING",
            reason: input.reason,
            details: {
              newValue: `${grant.level} (${grant.vendorRole ?? "Standard"})${exceptionObj.expiresAt ? ` until ${exceptionObj.expiresAt}` : ""}`,
              requestId,
            },
          });
          return { ok: true, message: `Access request for ${tool.name} submitted for approval.` };
        }

        executeOrQueueGrantProvisioning(db, grant, employee, tool, actor);
        appendAudit(db, {
          actor,
          action: "Granted Access Exception",
          targetType: "EMPLOYEE",
          targetId: employee.id,
          targetLabel: fullName(employee),
          tool,
          result: "SUCCESS",
          reason: input.reason,
          details: {
            newValue: `${grant.level} (${grant.vendorRole ?? "Standard"})${exceptionObj.expiresAt ? ` until ${exceptionObj.expiresAt}` : ""}`,
            approvedBy: actor.name,
            requestId,
          },
        });
        return { ok: true, message: `${tool.name} access updated for ${fullName(employee)}.` };
      });
    }

    case "revokeSingleGrant": {
      const grantId = String(args[0] || "");
      const reason = String(args[1] || "");
      return runWorkspaceMutation(ctx, (db) => {
        const grant = db.grants.find((g) => g.id === grantId);
        if (!grant) return { ok: false, message: "Access record not found." };
        const employee = db.employees.find((e) => e.id === grant.employeeId);
        const tool = db.tools.find((t) => t.id === grant.toolId);
        if (!employee || !tool) return { ok: false, message: "Employee or tool not found." };
        if (!canEditEmployee(actor) && !canConfigureToolSettings(actor, tool)) {
          return { ok: false, message: "You do not have permission to remove this access." };
        }
        const requestId = nextRequestId(db);
        const out = revokeSingleGrant(
          db,
          grant,
          employee,
          tool,
          actor,
          requestId,
          reason.trim() || "Access revoked by administrator"
        );
        return {
          ok: true,
          message: out.automatic
            ? `${tool.name} access removed automatically for ${fullName(employee)}.`
            : `Manual removal task created for ${tool.name} (${fullName(employee)}).`,
        };
      });
    }

    case "retryFailedProvisioning": {
      const grantId = String(args[0] || "");
      return runWorkspaceMutation(ctx, (db) => {
        const grant = db.grants.find((g) => g.id === grantId);
        if (!grant) return { ok: false, message: "Access grant not found." };
        const tool = db.tools.find((t) => t.id === grant.toolId);
        if (!tool) return { ok: false, message: "Tool not found." };
        if (!canEditEmployee(actor) && !canConfigureToolSettings(actor, tool)) {
          return { ok: false, message: "You do not have permission to retry provisioning." };
        }
        return retryFailedGrantProvisioning(db, grantId, actor);
      });
    }

    case "convertFailedToManualTask": {
      const grantId = String(args[0] || "");
      return runWorkspaceMutation(ctx, (db) => {
        const grant = db.grants.find((g) => g.id === grantId);
        if (!grant) return { ok: false, message: "Access grant not found." };
        const tool = db.tools.find((t) => t.id === grant.toolId);
        if (!tool) return { ok: false, message: "Tool not found." };
        if (!canEditEmployee(actor) && !canConfigureToolSettings(actor, tool)) {
          return { ok: false, message: "You do not have permission to convert this automation." };
        }
        const task = convertFailedGrantToManualTask(db, grantId, actor);
        return { ok: true, message: `Converted to manual task "${task.title}".` };
      });
    }

    case "updateEmployeeAvatar": {
      if (!canEditEmployee(actor)) {
        return {
          result: { ok: false, message: "You do not have permission to edit employee profiles." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const employeeId = String(args[0] || "");
      const photoDataUrl = (args[1] as string | null) ?? null;
      if (photoDataUrl && photoDataUrl.length > 600_000) {
        return {
          result: { ok: false, message: "Photo must be smaller than 512 KB." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      return runWorkspaceMutation(ctx, (db) => {
        const emp = db.employees.find((e) => e.id === employeeId);
        if (!emp) return { ok: false, message: "Employee not found." };
        emp.photoUrl = photoDataUrl;
        appendAudit(db, {
          actor,
          action: photoDataUrl ? "Updated Employee Photo" : "Removed Employee Photo",
          targetType: "EMPLOYEE",
          targetId: emp.id,
          targetLabel: fullName(emp),
          result: "SUCCESS",
        });
        return { ok: true, message: "Employee photo updated." };
      });
    }

    case "uploadEmployeeDocument": {
      if (!canManageEmployeeDocuments(actor)) {
        return {
          result: { ok: false, message: "Only P&C / HR Admin and Global Admin can upload employee documents." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const employeeId = String(args[0] || "");
      const kind = args[1] as DocumentKind;
      const cleanName = String(args[2] || "").trim();
      const sizeBytes = Number(args[3] || 204800);
      if (!cleanName) {
        return {
          result: { ok: false, message: "File name is required." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      return runWorkspaceMutation(ctx, (db) => {
        const emp = db.employees.find((e) => e.id === employeeId);
        if (!emp) return { ok: false, message: "Employee not found." };
        db.documents.unshift({
          id: uid("doc"),
          employeeId: emp.id,
          kind,
          fileName: cleanName,
          mimeType: "application/pdf",
          sizeBytes: Math.max(1024, sizeBytes),
          uploadedAt: new Date().toISOString(),
          uploadedById: actor.id,
          sample: false,
        });
        appendAudit(db, {
          actor,
          action: "Uploaded Employee Document",
          targetType: "EMPLOYEE",
          targetId: emp.id,
          targetLabel: fullName(emp),
          result: "SUCCESS",
          reason: `${kind}: ${cleanName}`,
        });
        return { ok: true, message: `Document "${cleanName}" added.` };
      });
    }

    case "deleteEmployeeDocument": {
      if (!canManageEmployeeDocuments(actor)) {
        return {
          result: { ok: false, message: "You do not have permission to delete employee documents." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const documentId = String(args[0] || "");
      return runWorkspaceMutation(ctx, (db) => {
        const idx = db.documents.findIndex((d) => d.id === documentId);
        if (idx === -1) return { ok: false, message: "Document not found." };
        const [removed] = db.documents.splice(idx, 1);
        const emp = db.employees.find((e) => e.id === removed.employeeId);
        appendAudit(db, {
          actor,
          action: "Deleted Employee Document",
          targetType: "EMPLOYEE",
          targetId: removed.employeeId,
          targetLabel: emp ? fullName(emp) : removed.employeeId,
          result: "SUCCESS",
          reason: removed.fileName,
        });
        return { ok: true, message: `Document "${removed.fileName}" removed.` };
      });
    }

    case "decideApproval": {
      const approvalId = String(args[0] || "");
      const decision = args[1] as "APPROVE" | "REJECT";
      const comment = args[2] as string | undefined;
      try {
        return await runWorkspaceMutation(ctx, (db) => {
          const out = decideApproval(db, approvalId, decision, actor, comment);
          const tool = db.tools.find((t) => t.id === out.approval.toolId);
          const emp = db.employees.find((e) => e.id === out.approval.employeeId);
          const targetName = emp ? fullName(emp) : "employee";
          const toolName = tool?.name ?? "tool";
          if (out.outcome === "REJECTED") {
            return { ok: true, message: `Rejected ${toolName} access for ${targetName}.` };
          }
          if (out.outcome === "AWAITING_SECOND_APPROVAL") {
            return { ok: true, message: `First approval recorded for ${toolName}. Waiting for second approver.` };
          }
          if (out.outcome === "APPROVED_MANUAL") {
            return { ok: true, message: `Access approved. Manual setup task created for ${toolName} Admin.` };
          }
          if (out.outcome === "APPROVED_FAILED") {
            return { ok: true, message: `Access approved, but ${toolName} automatic provisioning failed.` };
          }
          return { ok: true, message: `Access approved and provisioned in ${toolName}.` };
        });
      } catch (err) {
        return {
          result: { ok: false, message: err instanceof Error ? err.message : "Could not process approval." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
    }

    case "updateTaskStatus": {
      const taskId = String(args[0] || "");
      const newStatus = args[1] as TaskStatus;
      const note = args[2] as string | undefined;
      return runWorkspaceMutation(ctx, (db) => {
        const task = db.tasks.find((t) => t.id === taskId);
        if (!task) return { ok: false, message: "Task not found." };
        const tool = task.toolId ? db.tools.find((t) => t.id === task.toolId) ?? null : null;
        if (!canActOnTask(actor, task, tool)) {
          return { ok: false, message: "You do not have permission to update this task." };
        }
        const now = new Date().toISOString();
        const prevStatus = task.status;
        task.status = newStatus;
        task.history.unshift({
          at: now,
          byId: actor.id,
          status: newStatus,
          note: note?.trim() || `Status changed from ${prevStatus} to ${newStatus}`,
        });
        if (newStatus === "COMPLETED") {
          task.completedAt = now;
          task.completedById = actor.id;
          if (task.grantId) {
            const grant = db.grants.find((g) => g.id === task.grantId);
            if (grant) {
              if (task.intent === "PROVISION") {
                grant.status = "ACTIVE";
                grant.activatedAt = now;
                grant.updatedAt = now;
                grant.lastUsedAt = now;
              } else if (task.intent === "DEPROVISION") {
                grant.status = "REMOVED";
                grant.removedAt = now;
                grant.updatedAt = now;
              } else if (task.intent === "ROLE_CHANGE" && task.targetLevel) {
                grant.level = task.targetLevel;
                grant.vendorRole = tool?.vendorRoleMap[task.targetLevel] ?? grant.vendorRole;
                grant.status = "ACTIVE";
                grant.updatedAt = now;
              }
            }
          }
          if (task.jobId) {
            const job = db.jobs.find((j) => j.id === task.jobId);
            if (job) {
              job.status = "SUCCEEDED";
              job.finishedAt = now;
              job.result = "Completed via manual fallback task.";
            }
          }
        }
        const emp = task.employeeId ? db.employees.find((e) => e.id === task.employeeId) : null;
        appendAudit(db, {
          actor,
          action: newStatus === "COMPLETED" ? "Completed Manual Task" : "Updated Task Status",
          targetType: "TASK",
          targetId: task.id,
          targetLabel: emp ? fullName(emp) : task.title,
          tool,
          result: "SUCCESS",
          reason: task.title,
          details: { previousValue: prevStatus, newValue: newStatus, requestId: task.requestId ?? undefined },
        });
        return {
          ok: true,
          message:
            newStatus === "COMPLETED"
              ? "Task completed and access state updated."
              : `Task marked as ${newStatus.replace("_", " ").toLowerCase()}.`,
        };
      });
    }

    case "reassignTask": {
      const taskId = String(args[0] || "");
      const newAssigneeId = String(args[1] || "");
      return runWorkspaceMutation(ctx, (db) => {
        const task = db.tasks.find((t) => t.id === taskId);
        if (!task) return { ok: false, message: "Task not found." };
        const tool = task.toolId ? db.tools.find((t) => t.id === task.toolId) ?? null : null;
        if (!canActOnTask(actor, task, tool)) {
          return { ok: false, message: "You do not have permission to reassign this task." };
        }
        const targetAdmin = db.users.find((u) => u.id === newAssigneeId && u.status === "ACTIVE");
        if (!targetAdmin) return { ok: false, message: "Target administrator not found." };
        const oldAssignee = db.users.find((u) => u.id === task.assigneeId);
        task.assigneeId = targetAdmin.id;
        task.history.unshift({
          at: new Date().toISOString(),
          byId: actor.id,
          status: task.status,
          note: `Reassigned to ${targetAdmin.name}`,
        });
        appendAudit(db, {
          actor,
          action: "Reassigned Task",
          targetType: "TASK",
          targetId: task.id,
          targetLabel: task.title,
          tool,
          result: "SUCCESS",
          details: { previousValue: oldAssignee?.name ?? "Unassigned", newValue: targetAdmin.name },
        });
        pushNotification(db, {
          recipientId: targetAdmin.id,
          kind: "TASK",
          title: `Task assigned to you: ${task.title}`,
          body: task.description,
          href: "/tasks",
        });
        return { ok: true, message: `Task reassigned to ${targetAdmin.name}.` };
      });
    }

    case "addCatalogueTool": {
      if (!canAddNewTool(actor)) {
        return {
          result: { ok: false, message: "Only a Global Admin can add new SaaS tools." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const parsed = AddCatalogueToolSchema.safeParse(args[0]);
      if (!parsed.success) {
        return {
          result: { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid tool configuration." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const input = parsed.data;
      const cat = getCatalogueEntry(input.catalogueId);
      if (!cat) {
        return {
          result: { ok: false, message: "Catalogue product not found." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      return runWorkspaceMutation<{ toolId: string }>(ctx, async (db, tx) => {
        if (db.tools.some((t) => t.id === cat.id && !t.archived)) {
          return { ok: false, message: `${cat.productName} is already configured in your tools directory.` };
        }
        const now = new Date().toISOString();
        let credentialHint: string | null = null;
        if (input.secretToken && input.secretToken.trim().length > 0) {
          credentialHint = (
            await storeWorkspaceSecret(ctx.workspace.id, cat.id, input.secretToken, tx)
          ).credentialHint;
        }
        const isManual =
          input.connectionMethod === "MANUAL" ||
          input.accessMode === "MANUAL" ||
          input.provisioning === "MANUAL";
        const roles = cat.vendorRoles;
        const nextReview = new Date(Date.now() + 90 * 86400_000).toISOString().slice(0, 10);

        const newTool: Tool = {
          id: cat.id,
          catalogueId: cat.id,
          isCustom: false,
          name: cat.productName,
          vendor: cat.vendorName,
          category: cat.category,
          description: cat.description,
          website: cat.officialHomepage,
          documentationUrl: cat.officialApiDocumentation ?? cat.officialAdminDocumentation,
          accessMode: input.accessMode,
          provisioning: isManual ? "MANUAL" : input.provisioning,
          approvalPolicy: input.approvalPolicy,
          specificApproverId: input.approverIds[0] ?? input.primaryAdminId,
          allowManagerApproval: true,
          primaryAdminId: input.primaryAdminId,
          backupAdminIds: input.backupAdminIds,
          approverIds: input.approverIds.length > 0 ? input.approverIds : [input.primaryAdminId],
          vendorRoleMap: {
            VIEW_ONLY: roles[roles.length - 1] ?? "Viewer",
            STANDARD: roles[Math.min(1, roles.length - 1)] ?? "Member",
            ELEVATED: roles[0] ?? "Admin",
            ADMIN: roles[0] ?? "Admin",
          },
          capabilityOverrides: {},
          capabilityConfirmedById: actor.id,
          integration: {
            method: input.connectionMethod,
            status:
              input.accessMode === "NOT_CONNECTED"
                ? "NOT_CONFIGURED"
                : input.connectionMethod === "MANUAL"
                  ? "MANUAL_ONLY"
                  : "CONNECTED",
            mode: "DEMO",
            scenario: "HEALTHY",
            connectedById: actor.id,
            connectedAt: now,
            lastCheckAt: now,
            lastSuccessAt: now,
            lastError: null,
            credentialHint,
            credentialRotatedAt: credentialHint ? now : null,
            apiUrl: input.apiUrl || null,
            scopes: ["users:read", "users:write"],
          },
          supportsOwnershipTransfer: false,
          purchasedSeats: input.purchasedSeats ?? null,
          manualInstructions:
            input.manualInstructions?.trim() ||
            `Invite employee in ${cat.productName} administration and assign the requested role.`,
          lastReviewedAt: now.slice(0, 10),
          nextReviewAt: nextReview,
          createdAt: now,
          createdById: actor.id,
          archived: false,
        };
        db.tools.unshift(newTool);
        appendAudit(db, {
          actor,
          action: "Added SaaS Tool",
          targetType: "TOOL",
          targetId: newTool.id,
          targetLabel: newTool.name,
          tool: newTool,
          result: "SUCCESS",
          reason: `Configured from SaaS Catalogue (${newTool.accessMode}, ${newTool.integration.method})`,
          details: { newValue: `${newTool.name} · Mode: ${newTool.accessMode} · Connection: ${newTool.integration.method}` },
        });
        return {
          ok: true,
          message: `${newTool.name} added to Access Hub.`,
          data: { toolId: newTool.id },
        };
      });
    }

    case "addCustomTool": {
      if (!canAddNewTool(actor)) {
        return {
          result: { ok: false, message: "Only a Global Admin can add custom SaaS tools." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const parsed = AddCustomToolSchema.safeParse(args[0]);
      if (!parsed.success) {
        return {
          result: { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid custom tool configuration." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const input = parsed.data;
      return runWorkspaceMutation<{ toolId: string }>(ctx, (db) => {
        const slug = input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "custom-tool";
        const toolId = db.tools.some((t) => t.id === slug) ? `${slug}-${uid("c").slice(-4)}` : slug;
        const now = new Date().toISOString();
        const nextReview = new Date(Date.now() + 90 * 86400_000).toISOString().slice(0, 10);
        const overrides: Partial<Record<CapabilityKey, CapabilityState>> = {};
        for (const key of CAPABILITY_KEYS) {
          overrides[key] = (input.capabilities[key] as CapabilityState) ?? "UNKNOWN";
        }
        const newTool: Tool = {
          id: toolId,
          catalogueId: "custom-internal-tool",
          isCustom: true,
          name: input.name,
          vendor: input.vendor,
          category: input.category,
          description: input.description,
          website: input.website || null,
          documentationUrl: input.documentationUrl || null,
          accessMode: input.accessMode,
          provisioning: input.connectionMethod === "MANUAL" ? "MANUAL" : "CONNECTOR",
          approvalPolicy: "ANY_ONE",
          specificApproverId: input.approverIds[0] ?? input.primaryAdminId,
          allowManagerApproval: true,
          primaryAdminId: input.primaryAdminId,
          backupAdminIds: input.backupAdminIds,
          approverIds: input.approverIds.length > 0 ? input.approverIds : [input.primaryAdminId],
          vendorRoleMap: {
            VIEW_ONLY: "Read-Only",
            STANDARD: "Operator",
            ELEVATED: "Power User",
            ADMIN: "Admin",
          },
          capabilityOverrides: overrides,
          capabilityConfirmedById: actor.id,
          integration: {
            method: input.connectionMethod,
            status: input.connectionMethod === "MANUAL" ? "MANUAL_ONLY" : "CONNECTED",
            mode: "DEMO",
            scenario: "HEALTHY",
            connectedById: actor.id,
            connectedAt: now,
            lastCheckAt: now,
            lastSuccessAt: now,
            lastError: null,
            credentialHint: null,
            credentialRotatedAt: null,
            apiUrl: null,
            scopes: [],
          },
          supportsOwnershipTransfer: false,
          purchasedSeats: null,
          manualInstructions: input.manualInstructions,
          lastReviewedAt: now.slice(0, 10),
          nextReviewAt: nextReview,
          createdAt: now,
          createdById: actor.id,
          archived: false,
        };
        db.tools.unshift(newTool);
        appendAudit(db, {
          actor,
          action: "Created Custom Tool",
          targetType: "TOOL",
          targetId: newTool.id,
          targetLabel: newTool.name,
          tool: newTool,
          result: "SUCCESS",
          reason: `Custom tool (${newTool.vendor})`,
          details: { newValue: `${newTool.name} · ${newTool.accessMode} · ${newTool.integration.method}` },
        });
        return {
          ok: true,
          message: `Custom tool "${newTool.name}" created.`,
          data: { toolId: newTool.id },
        };
      });
    }

    case "updateToolConfiguration": {
      const params = args[0] as {
        toolId: string;
        accessMode: Tool["accessMode"];
        provisioning: Tool["provisioning"];
        approvalPolicy: ApprovalPolicy;
        primaryAdminId: string;
        backupAdminIds: string[];
        approverIds: string[];
        purchasedSeats: number | null;
        manualInstructions: string;
        vendorRoleMap: Partial<Record<AccessLevel, string>>;
      };
      return runWorkspaceMutation(ctx, (db) => {
        const tool = db.tools.find((t) => t.id === params.toolId);
        if (!tool) return { ok: false, message: "Tool not found." };
        if (!canConfigureToolSettings(actor, tool)) {
          return { ok: false, message: "You do not have permission to configure this tool." };
        }
        const prevSummary = `${tool.accessMode} / ${tool.provisioning} / Primary: ${tool.primaryAdminId}`;
        tool.accessMode = params.accessMode;
        tool.provisioning = params.provisioning;
        tool.approvalPolicy = params.approvalPolicy;
        tool.primaryAdminId = params.primaryAdminId;
        tool.backupAdminIds = params.backupAdminIds;
        tool.approverIds = params.approverIds.length > 0 ? params.approverIds : [params.primaryAdminId];
        tool.purchasedSeats = params.purchasedSeats;
        tool.manualInstructions = params.manualInstructions.trim();
        tool.vendorRoleMap = { ...tool.vendorRoleMap, ...params.vendorRoleMap };
        appendAudit(db, {
          actor,
          action: "Updated Tool Configuration",
          targetType: "TOOL",
          targetId: tool.id,
          targetLabel: tool.name,
          tool,
          result: "SUCCESS",
          details: {
            previousValue: prevSummary,
            newValue: `${tool.accessMode} / ${tool.provisioning} / Primary: ${tool.primaryAdminId}`,
          },
        });
        return { ok: true, message: `${tool.name} configuration saved.` };
      });
    }

    case "testToolConnection": {
      const toolId = String(args[0] || "");
      return runWorkspaceMutation(ctx, (db) => {
        const tool = db.tools.find((t) => t.id === toolId);
        if (!tool) return { ok: false, message: "Tool not found." };
        if (!canTestOrReconnectIntegration(actor, tool)) {
          return { ok: false, message: "You do not have permission to test this integration." };
        }
        const connector = getConnector(tool);
        const check = connector.testConnection();
        const now = new Date().toISOString();
        tool.integration.lastCheckAt = now;
        if (check.ok) {
          tool.integration.status = "CONNECTED";
          tool.integration.lastSuccessAt = now;
          tool.integration.lastError = null;
          appendAudit(db, {
            actor,
            action: "Tested Integration Connection",
            targetType: "INTEGRATION",
            targetId: tool.id,
            targetLabel: tool.name,
            tool,
            result: "SUCCESS",
            details: { executionResult: check.data?.summary ?? "Connection healthy" },
          });
          return { ok: true, message: check.data?.summary ?? `Connection to ${tool.name} succeeded.` };
        }
        appendAudit(db, {
          actor,
          action: "Tested Integration Connection",
          targetType: "INTEGRATION",
          targetId: tool.id,
          targetLabel: tool.name,
          tool,
          result: "FAILURE",
          reason: check.errorMessage,
          details: { executionResult: check.errorMessage ?? "Connection check failed" },
        });
        return { ok: false, message: check.errorMessage ?? `Could not connect to ${tool.name}.` };
      });
    }

    case "reconnectToolIntegration": {
      const params = args[0] as {
        toolId: string;
        method: ConnectionMethod;
        apiUrl?: string | null;
        secretToken?: string | null;
      };
      return runWorkspaceMutation(ctx, async (db, tx) => {
        const tool = db.tools.find((t) => t.id === params.toolId);
        if (!tool) return { ok: false, message: "Tool not found." };
        if (!canTestOrReconnectIntegration(actor, tool)) {
          return { ok: false, message: "You do not have permission to reconnect this integration." };
        }
        const now = new Date().toISOString();
        const prevStatus = tool.integration.status;
        tool.integration.method = params.method;
        if (params.method === "MANUAL") {
          tool.integration.status = "MANUAL_ONLY";
          tool.integration.scenario = "HEALTHY";
          tool.integration.lastError = null;
          tool.provisioning = "MANUAL";
          await removeWorkspaceSecret(ctx.workspace.id, tool.id, tx);
        } else {
          if (params.secretToken && params.secretToken.trim().length > 0) {
            const stored = await storeWorkspaceSecret(ctx.workspace.id, tool.id, params.secretToken, tx);
            tool.integration.credentialHint = stored.credentialHint;
            tool.integration.credentialRotatedAt = now;
          }
          tool.integration.status = "CONNECTED";
          tool.integration.scenario = "HEALTHY";
          tool.integration.connectedById = actor.id;
          tool.integration.connectedAt = now;
          tool.integration.lastCheckAt = now;
          tool.integration.lastSuccessAt = now;
          tool.integration.lastError = null;
          if (params.apiUrl !== undefined) {
            tool.integration.apiUrl = params.apiUrl || tool.integration.apiUrl;
          }
          if (tool.accessMode === "NOT_CONNECTED") {
            tool.accessMode = "AUTOMATIC";
          }
        }
        appendAudit(db, {
          actor,
          action: "Reconnected Integration",
          targetType: "INTEGRATION",
          targetId: tool.id,
          targetLabel: tool.name,
          tool,
          result: "SUCCESS",
          reason: `Authenticated via ${params.method}`,
          details: { previousValue: prevStatus, newValue: tool.integration.status },
        });
        return {
          ok: true,
          message: `${tool.name} reconnected (${tool.integration.method}). Connection is healthy.`,
        };
      });
    }

    case "rotateToolCredentials": {
      if (!canRotateOrDisconnectSecrets(actor)) {
        return {
          result: { ok: false, message: "Only a Global Admin can rotate connector secrets." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const toolId = String(args[0] || "");
      const newSecret = args[1] as string | undefined;
      return runWorkspaceMutation(ctx, async (db, tx) => {
        const tool = db.tools.find((t) => t.id === toolId);
        if (!tool) return { ok: false, message: "Tool not found." };
        const rotated = await rotateWorkspaceSecret(ctx.workspace.id, tool.id, newSecret, tx);
        const prevHint = tool.integration.credentialHint ?? "None";
        tool.integration.credentialHint = rotated.credentialHint;
        tool.integration.credentialRotatedAt = rotated.rotatedAt;
        tool.integration.status = "CONNECTED";
        tool.integration.scenario = "HEALTHY";
        tool.integration.lastError = null;
        appendAudit(db, {
          actor,
          action: "Rotated Integration Credentials",
          targetType: "INTEGRATION",
          targetId: tool.id,
          targetLabel: tool.name,
          tool,
          result: "SUCCESS",
          reason: "Credential rotated and encrypted in vault",
          details: {
            previousValue: `Masked credential ${prevHint}`,
            newValue: `Masked credential ${rotated.credentialHint}`,
          },
        });
        return {
          ok: true,
          message: `Credentials rotated for ${tool.name}. New masked reference: ${rotated.credentialHint}.`,
        };
      });
    }

    case "disconnectToolIntegration": {
      if (!canRotateOrDisconnectSecrets(actor)) {
        return {
          result: { ok: false, message: "Only a Global Admin can disconnect an integration." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const toolId = String(args[0] || "");
      return runWorkspaceMutation(ctx, async (db, tx) => {
        const tool = db.tools.find((t) => t.id === toolId);
        if (!tool) return { ok: false, message: "Tool not found." };
        await removeWorkspaceSecret(ctx.workspace.id, tool.id, tx);
        const prevStatus = tool.integration.status;
        tool.integration.status = "NOT_CONFIGURED";
        tool.integration.credentialHint = null;
        tool.integration.lastError = "Disconnected by Global Administrator.";
        tool.provisioning = "MANUAL";
        appendAudit(db, {
          actor,
          action: "Disconnected Integration",
          targetType: "INTEGRATION",
          targetId: tool.id,
          targetLabel: tool.name,
          tool,
          result: "SUCCESS",
          reason: "Integration disconnected; fallback switched to Manual Provisioning",
          details: { previousValue: prevStatus, newValue: "NOT_CONFIGURED (Manual Fallback)" },
        });
        return {
          ok: true,
          message: `${tool.name} integration disconnected. Access changes will use Manual Tasks until reconnected.`,
        };
      });
    }

    case "setToolMockScenario": {
      const toolId = String(args[0] || "");
      const scenario = args[1] as MockScenario;
      return runWorkspaceMutation(ctx, (db) => {
        const tool = db.tools.find((t) => t.id === toolId);
        if (!tool) return { ok: false, message: "Tool not found." };
        if (!canTestOrReconnectIntegration(actor, tool)) {
          return { ok: false, message: "You do not have permission to change connector test states." };
        }
        tool.integration.scenario = scenario;
        if (scenario === "HEALTHY") {
          tool.integration.status = tool.integration.method === "MANUAL" ? "MANUAL_ONLY" : "CONNECTED";
          tool.integration.lastError = null;
        } else if (scenario === "AUTH_EXPIRED") {
          tool.integration.status = "AUTH_EXPIRED";
          tool.integration.lastError = "Simulated OAuth / API token expiration (HTTP 401).";
        } else if (scenario === "UNREACHABLE") {
          tool.integration.status = "CONNECTION_ERROR";
          tool.integration.lastError = "Simulated provider network timeout / 503.";
        } else if (scenario === "PROVISIONING_FAILURE") {
          tool.integration.status = "NEEDS_ATTENTION";
          tool.integration.lastError = "Simulated HTTP 422 provisioning rejection.";
        }
        appendAudit(db, {
          actor,
          action: "Changed Connector Test Scenario",
          targetType: "INTEGRATION",
          targetId: tool.id,
          targetLabel: tool.name,
          tool,
          result: "INFO",
          details: { newValue: scenario },
        });
        return {
          ok: true,
          message: `${tool.name} connector state set to ${scenario.replace("_", " ").toLowerCase()}.`,
        };
      });
    }

    case "deleteCustomTool": {
      if (!canDeleteCustomTool(actor)) {
        return {
          result: { ok: false, message: "Only a Global Admin can delete a custom tool." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const toolId = String(args[0] || "");
      return runWorkspaceMutation(ctx, async (db, tx) => {
        const tool = db.tools.find((t) => t.id === toolId);
        if (!tool) return { ok: false, message: "Tool not found." };
        if (!tool.isCustom) {
          return {
            ok: false,
            message: "Standard catalogue tools cannot be deleted; disconnect the integration instead.",
          };
        }
        tool.archived = true;
        await removeWorkspaceSecret(ctx.workspace.id, tool.id, tx);
        appendAudit(db, {
          actor,
          action: "Deleted Custom Tool",
          targetType: "TOOL",
          targetId: tool.id,
          targetLabel: tool.name,
          tool,
          result: "SUCCESS",
          reason: "Custom tool archived and removed from active catalogue",
        });
        return { ok: true, message: `Custom tool "${tool.name}" deleted.` };
      });
    }

    case "updateAccessProfile": {
      if (!canManageAccessProfiles(actor)) {
        return {
          result: { ok: false, message: "Only a Global Admin can modify Access Profiles." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const params = args[0] as {
        profileId: string;
        name: string;
        description: string;
        entries: ProfileEntry[];
        applyToExistingEmployees: boolean;
      };
      return runWorkspaceMutation(ctx, (db) => {
        const profile = db.profiles.find((p) => p.id === params.profileId);
        if (!profile) return { ok: false, message: "Access Profile not found." };
        const now = new Date().toISOString();
        profile.name = params.name.trim() || profile.name;
        profile.description = params.description.trim() || profile.description;
        profile.entries = params.entries.filter((e) => e.level !== "NO_ACCESS");
        profile.version += 1;
        profile.updatedAt = now;
        profile.updatedById = actor.id;
        profile.lastReviewedAt = now.slice(0, 10);

        const affectedEmployees = db.employees.filter(
          (e) =>
            (e.status === "ACTIVE" || e.status === "UPCOMING") &&
            (e.profileId === profile.id ||
              profile.department === null ||
              (profile.department === e.department &&
                (profile.jobRole === null || profile.jobRole === e.jobRole)))
        );
        let reconciledCount = 0;
        if (params.applyToExistingEmployees) {
          for (const emp of affectedEmployees) {
            startEmployeeOnboarding(
              db,
              emp.id,
              profile.entries.map((entry) => ({
                toolId: entry.toolId,
                level: entry.level,
                vendorRole: entry.vendorRole,
                reasonLabel: `${profile.name} Profile (v${profile.version})`,
                profileId: profile.id,
              })),
              actor
            );
            reconciledCount++;
          }
        }
        appendAudit(db, {
          actor,
          action: "Updated Access Profile",
          targetType: "PROFILE",
          targetId: profile.id,
          targetLabel: profile.name,
          result: "SUCCESS",
          reason: params.applyToExistingEmployees
            ? `Updated to v${profile.version} and reconciled ${reconciledCount} employees`
            : `Updated to v${profile.version}`,
          details: { newValue: `${profile.entries.length} tools in profile v${profile.version}` },
        });
        return {
          ok: true,
          message: params.applyToExistingEmployees
            ? `Profile "${profile.name}" updated and applied to ${reconciledCount} employee(s).`
            : `Profile "${profile.name}" saved (v${profile.version}).`,
        };
      });
    }

    case "createAccessProfile": {
      if (!canManageAccessProfiles(actor)) {
        return {
          result: { ok: false, message: "Only a Global Admin can create Access Profiles." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const params = args[0] as {
        name: string;
        department: Department | null;
        jobRole: string | null;
        description: string;
        entries: ProfileEntry[];
      };
      return runWorkspaceMutation(ctx, (db) => {
        const now = new Date().toISOString();
        const profile = {
          id: uid("prof"),
          name: params.name.trim(),
          department: params.department,
          jobRole: params.jobRole?.trim() || null,
          description: params.description.trim(),
          entries: params.entries.filter((e) => e.level !== "NO_ACCESS"),
          version: 1,
          createdAt: now,
          updatedAt: now,
          updatedById: actor.id,
          lastReviewedAt: now.slice(0, 10),
        };
        db.profiles.push(profile);
        appendAudit(db, {
          actor,
          action: "Created Access Profile",
          targetType: "PROFILE",
          targetId: profile.id,
          targetLabel: profile.name,
          result: "SUCCESS",
          details: { newValue: `${profile.entries.length} tools` },
        });
        return { ok: true, message: `Access Profile "${profile.name}" created.` };
      });
    }

    case "decideReviewItem": {
      if (!canRunAccessReview(actor)) {
        return {
          result: { ok: false, message: "You do not have permission to record review decisions." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const campaignId = String(args[0] || "");
      const itemId = String(args[1] || "");
      const decision = args[2] as ReviewDecision;
      return runWorkspaceMutation(ctx, (db) => {
        const campaign = db.reviews.find((r) => r.id === campaignId);
        if (!campaign) return { ok: false, message: "Review campaign not found." };
        const item = campaign.items.find((i) => i.id === itemId);
        if (!item) return { ok: false, message: "Review item not found." };
        const now = new Date().toISOString();
        item.decision = decision;
        item.decidedById = actor.id;
        item.decidedAt = now;
        if (decision === "REVOKE" && item.grantId) {
          const grant = db.grants.find((g) => g.id === item.grantId);
          if (grant) {
            const emp = db.employees.find((e) => e.id === grant.employeeId);
            const tool = db.tools.find((t) => t.id === grant.toolId);
            if (emp && tool) {
              revokeSingleGrant(db, grant, emp, tool, actor, nextRequestId(db), `Revoked during ${campaign.title}`);
            }
          }
        }
        if (item.toolId) {
          const tool = db.tools.find((t) => t.id === item.toolId);
          if (tool) tool.lastReviewedAt = now.slice(0, 10);
        }
        if (campaign.items.every((i) => i.decision !== null)) {
          campaign.status = "COMPLETED";
          campaign.completedAt = now;
        }
        appendAudit(db, {
          actor,
          action: `Review Decision: ${decision}`,
          targetType: "REVIEW",
          targetId: campaign.id,
          targetLabel: item.label,
          result: "SUCCESS",
          reason: campaign.title,
          details: { newValue: decision },
        });
        return {
          ok: true,
          message:
            decision === "REVOKE"
              ? "Marked for revocation and initiated access removal."
              : `Review decision (${decision}) recorded.`,
        };
      });
    }

    case "startReviewCampaign": {
      if (!canRunAccessReview(actor)) {
        return {
          result: { ok: false, message: "You do not have permission to launch access reviews." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const type = args[0] as ReviewType;
      return runWorkspaceMutation(ctx, (db) => {
        const now = new Date().toISOString();
        const items: ReviewItem[] = [];
        let title = "Access Review";
        if (type === "QUARTERLY_ACCESS") {
          title = "Quarterly Sensitive & Elevated Access Review";
          for (const g of db.grants.filter((gr) => gr.status === "ACTIVE" && (gr.level === "ADMIN" || gr.level === "ELEVATED"))) {
            const emp = db.employees.find((e) => e.id === g.employeeId);
            const tool = db.tools.find((t) => t.id === g.toolId);
            if (!emp || !tool) continue;
            items.push({
              id: uid("ri"),
              grantId: g.id,
              employeeId: emp.id,
              toolId: tool.id,
              profileId: g.profileId,
              label: `${fullName(emp)} → ${tool.name} (${g.level})`,
              detail: `${g.reasonLabel} · Role: ${g.vendorRole ?? g.level}`,
              decision: null,
              decidedById: null,
              decidedAt: null,
            });
          }
        } else if (type === "TOOL_OWNERSHIP") {
          title = "Tool Ownership & Backup Admin Review";
          for (const tool of db.tools.filter((t) => !t.archived)) {
            const primary = db.users.find((u) => u.id === tool.primaryAdminId);
            items.push({
              id: uid("ri"),
              grantId: null,
              employeeId: null,
              toolId: tool.id,
              profileId: null,
              label: `${tool.name} · Primary Admin: ${primary?.name ?? "Unassigned"}`,
              detail: `${tool.backupAdminIds.length} backup admin(s), ${tool.approverIds.length} approver(s)`,
              decision: null,
              decidedById: null,
              decidedAt: null,
            });
          }
        } else if (type === "INACTIVE_LICENCE") {
          title = "Inactive Licence Review (>30 days without activity)";
          const cutoff = Date.now() - 30 * 86400_000;
          for (const g of db.grants.filter((gr) => gr.status === "ACTIVE")) {
            if (g.lastUsedAt && new Date(g.lastUsedAt).getTime() < cutoff) {
              const emp = db.employees.find((e) => e.id === g.employeeId);
              const tool = db.tools.find((t) => t.id === g.toolId);
              if (!emp || !tool) continue;
              items.push({
                id: uid("ri"),
                grantId: g.id,
                employeeId: emp.id,
                toolId: tool.id,
                profileId: g.profileId,
                label: `${fullName(emp)} → ${tool.name}`,
                detail: `Last used ${g.lastUsedAt.slice(0, 10)}`,
                decision: null,
                decidedById: null,
                decidedAt: null,
              });
            }
          }
        } else if (type === "FORMER_EMPLOYEE_ACCOUNTS") {
          title = "Former & Leaving Employee Account Audit";
          for (const emp of db.employees.filter((e) => e.status === "FORMER" || e.status === "LEAVING")) {
            const activeGrants = db.grants.filter((g) => g.employeeId === emp.id && g.status !== "REMOVED");
            items.push({
              id: uid("ri"),
              grantId: activeGrants[0]?.id ?? null,
              employeeId: emp.id,
              toolId: activeGrants[0]?.toolId ?? null,
              profileId: null,
              label: `${fullName(emp)} (${emp.status})`,
              detail:
                activeGrants.length === 0
                  ? "0 active accounts remaining (Verified clean)."
                  : `${activeGrants.length} account(s) still active or pending removal.`,
              decision: activeGrants.length === 0 ? "RESOLVED" : null,
              decidedById: activeGrants.length === 0 ? actor.id : null,
              decidedAt: activeGrants.length === 0 ? now : null,
            });
          }
        } else if (type === "ACCESS_EXCEPTIONS") {
          title = "Active Access Exceptions & Temporary Grants Review";
          for (const g of db.grants.filter((gr) => gr.status === "ACTIVE" && gr.exception !== null)) {
            const emp = db.employees.find((e) => e.id === g.employeeId);
            const tool = db.tools.find((t) => t.id === g.toolId);
            if (!emp || !tool) continue;
            items.push({
              id: uid("ri"),
              grantId: g.id,
              employeeId: emp.id,
              toolId: tool.id,
              profileId: null,
              label: `${fullName(emp)} → ${tool.name} (${g.level})`,
              detail: `Reason: ${g.exception?.reason}${g.exception?.expiresAt ? ` · Expires ${g.exception.expiresAt}` : ""}`,
              decision: null,
              decidedById: null,
              decidedAt: null,
            });
          }
        } else if (type === "RECONCILIATION") {
          title = "Employee vs Active Account Reconciliation";
          for (const emp of db.employees.filter((e) => e.status === "ACTIVE")) {
            const empGrants = db.grants.filter((g) => g.employeeId === emp.id && g.status === "ACTIVE");
            items.push({
              id: uid("ri"),
              grantId: null,
              employeeId: emp.id,
              toolId: null,
              profileId: emp.profileId,
              label: `${fullName(emp)} (${emp.department} · ${emp.jobRole})`,
              detail: `${empGrants.length} active tool account(s) reconciled against ${emp.email}`,
              decision: null,
              decidedById: null,
              decidedAt: null,
            });
          }
        } else if (type === "INTEGRATION_HEALTH") {
          title = "Integration & Connector Health Review";
          for (const tool of db.tools.filter((t) => !t.archived)) {
            items.push({
              id: uid("ri"),
              grantId: null,
              employeeId: null,
              toolId: tool.id,
              profileId: null,
              label: `${tool.name} (${tool.integration.method})`,
              detail: `Status: ${tool.integration.status}${tool.integration.lastError ? ` — ${tool.integration.lastError}` : ""}`,
              decision: null,
              decidedById: null,
              decidedAt: null,
            });
          }
        } else {
          title = "Access Profile Standardisation Review";
          for (const prof of db.profiles) {
            items.push({
              id: uid("ri"),
              grantId: null,
              employeeId: null,
              toolId: null,
              profileId: prof.id,
              label: `${prof.name} (v${prof.version})`,
              detail: `${prof.entries.length} standard tools · Last reviewed ${prof.lastReviewedAt ?? "—"}`,
              decision: null,
              decidedById: null,
              decidedAt: null,
            });
          }
        }
        const dueDate = new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10);
        const campaign = {
          id: uid("rev"),
          type,
          title,
          createdAt: now,
          createdById: actor.id,
          dueAt: dueDate,
          status: items.length > 0 && items.every((i) => i.decision !== null) ? ("COMPLETED" as const) : ("OPEN" as const),
          completedAt: items.length > 0 && items.every((i) => i.decision !== null) ? now : null,
          items,
        };
        db.reviews.unshift(campaign);
        appendAudit(db, {
          actor,
          action: "Started Access Review Campaign",
          targetType: "REVIEW",
          targetId: campaign.id,
          targetLabel: campaign.title,
          result: "SUCCESS",
          details: { newValue: `${items.length} review items` },
        });
        return { ok: true, message: `Launched "${title}" with ${items.length} item(s).` };
      });
    }

    case "changeSystemAdminRole": {
      if (!canManageSystemAdmins(actor)) {
        return {
          result: { ok: false, message: "Only a Global Admin can change system roles." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const targetUserId = String(args[0] || "");
      const newRole = args[1] as SystemRole;
      return runWorkspaceMutation(ctx, async (db, tx) => {
        const target = db.users.find((u) => u.id === targetUserId);
        if (!target) return { ok: false, message: "Administrator not found." };
        if (target.isPrimaryGlobalAdmin && newRole !== "GLOBAL_ADMIN") {
          return {
            ok: false,
            message: "The Primary Global Admin role cannot be downgraded without transferring primary ownership first.",
          };
        }
        const oldRole = target.role;
        await tx.query(
          `UPDATE users SET role = $1 WHERE id = $2 AND workspace_id = $3`,
          [newRole, target.id, ctx.workspace.id]
        );
        target.role = newRole;
        appendAudit(db, {
          actor,
          action: "Changed Administrator System Role",
          targetType: "USER",
          targetId: target.id,
          targetLabel: target.name,
          result: "SUCCESS",
          details: { previousValue: oldRole, newValue: newRole },
        });
        return { ok: true, message: `${target.name}'s system role updated to ${newRole.replace("_", " ")}.` };
      });
    }

    case "toggleSystemAdminStatus": {
      if (!canManageSystemAdmins(actor)) {
        return {
          result: { ok: false, message: "Only a Global Admin can disable or enable administrators." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const targetUserId = String(args[0] || "");
      return runWorkspaceMutation(ctx, async (db, tx) => {
        const target = db.users.find((u) => u.id === targetUserId);
        if (!target) return { ok: false, message: "Administrator not found." };
        if (target.isPrimaryGlobalAdmin) {
          return { ok: false, message: "The Primary Global Admin account cannot be disabled." };
        }
        if (target.id === actor.id) {
          return { ok: false, message: "You cannot disable your own active administrator account." };
        }
        const oldStatus = target.status;
        const nextStatus = target.status === "ACTIVE" ? "DISABLED" : "ACTIVE";
        await tx.query(
          `UPDATE users SET status = $1 WHERE id = $2 AND workspace_id = $3`,
          [nextStatus, target.id, ctx.workspace.id]
        );
        if (nextStatus === "DISABLED") {
          await tx.query(`DELETE FROM sessions WHERE user_id = $1`, [target.id]);
        }
        target.status = nextStatus;
        appendAudit(db, {
          actor,
          action: nextStatus === "DISABLED" ? "Disabled Administrator" : "Re-enabled Administrator",
          targetType: "USER",
          targetId: target.id,
          targetLabel: target.name,
          result: "SUCCESS",
          details: { previousValue: oldStatus, newValue: nextStatus },
        });
        return { ok: true, message: `${target.name} is now ${nextStatus.toLowerCase()}.` };
      });
    }

    case "updateSecuritySettings": {
      if (!canManageSecuritySettings(actor)) {
        return {
          result: { ok: false, message: "Only a Global Admin can modify security settings." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const params = args[0] as {
        viewerDocumentPolicy: "NONE" | "METADATA";
        requireSeparationOfDuties: boolean;
        adminAlwaysRequiresApproval: boolean;
        day7ReviewEnabled: boolean;
        sessionTimeoutHours: number;
        notifyByEmail: boolean;
      };
      return runWorkspaceMutation(ctx, (db) => {
        db.settings.viewerDocumentPolicy = params.viewerDocumentPolicy;
        db.settings.requireSeparationOfDuties = params.requireSeparationOfDuties;
        db.settings.adminAlwaysRequiresApproval = params.adminAlwaysRequiresApproval;
        db.settings.day7ReviewEnabled = params.day7ReviewEnabled;
        db.settings.sessionTimeoutHours = params.sessionTimeoutHours;
        db.settings.notifyByEmail = params.notifyByEmail;
        appendAudit(db, {
          actor,
          action: "Updated Security Policy Settings",
          targetType: "SYSTEM",
          targetId: "settings",
          targetLabel: "Global Security Policy",
          result: "SUCCESS",
          details: {
            newValue: `SoD=${params.requireSeparationOfDuties}, AdminApproval=${params.adminAlwaysRequiresApproval}, ViewerDocs=${params.viewerDocumentPolicy}`,
          },
        });
        return { ok: true, message: "Security and governance settings updated." };
      });
    }

    case "updateWorkspaceBranding": {
      if (!canManageSecuritySettings(actor)) {
        return {
          result: { ok: false, message: "Only a Global Admin can update workspace branding." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const parsed = UpdateWorkspaceBrandingSchema.safeParse(args[0]);
      if (!parsed.success) {
        return {
          result: { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid branding details." },
          bundle: await loadWorkspaceBundle(ctx),
        };
      }
      const input = parsed.data;
      return runWorkspaceMutation(ctx, async (db, tx) => {
        await tx.query(
          `UPDATE workspaces
           SET name = $1, work_email_domain = $2, logo_url = $3, brand_color = COALESCE($4, brand_color), updated_at = NOW()
           WHERE id = $5`,
          [
            input.companyName,
            input.workEmailDomain,
            input.logoUrl ?? null,
            input.brandColor ?? null,
            ctx.workspace.id,
          ]
        );
        db.settings.companyName = input.companyName;
        db.settings.workEmailDomain = input.workEmailDomain;
        db.settings.logoUrl = input.logoUrl ?? null;
        if (input.brandColor) db.settings.brandColor = input.brandColor;
        appendAudit(db, {
          actor,
          action: "Updated Workspace Branding",
          targetType: "SYSTEM",
          targetId: ctx.workspace.id,
          targetLabel: input.companyName,
          result: "SUCCESS",
        });
        return { ok: true, message: "Company branding & workspace details updated." };
      });
    }

    case "markAllNotificationsRead": {
      return runWorkspaceMutation(ctx, (db) => {
        const now = new Date().toISOString();
        for (const n of db.notifications) {
          if (!n.readAt && (n.recipientId === actor.id || actor.role === "GLOBAL_ADMIN")) {
            n.readAt = now;
          }
        }
        return { ok: true, message: "All notifications marked as read." };
      });
    }

    default:
      return {
        result: { ok: false, message: `Unsupported action: ${action}` },
        bundle: await loadWorkspaceBundle(ctx),
      };
  }
}
