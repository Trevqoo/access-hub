import {
  canAutoDeprovisionTool,
  canAutoProvisionTool,
  canAutoUpdateRoleTool,
  getConnector,
} from "@/lib/connectors";
import { ACCESS_LEVEL_INFO, fullName } from "@/lib/domain/helpers";
import type {
  AccessException,
  AccessGrant,
  AccessLevel,
  AccessProfile,
  Approval,
  AppUser,
  AuditDetails,
  AuditEvent,
  AuditResult,
  AuditTargetType,
  AutomationJob,
  Database,
  Department,
  Employee,
  GrantSource,
  NotificationKind,
  Task,
  Tool,
} from "@/lib/domain/types";
import { evaluateApprovalPermission } from "@/lib/rbac/permissions";
import { scrubAuditDetails } from "@/lib/security/mask";

export type ProvisioningBucket = "AUTOMATIC" | "APPROVAL_REQUIRED" | "MANUAL" | "NOT_CONNECTED";

export interface RecommendedAccessItem {
  toolId: string;
  toolName: string;
  category: string;
  level: AccessLevel;
  vendorRole: string | null;
  source: GrantSource;
  reasonLabel: string;
  profileId: string | null;
  bucket: ProvisioningBucket;
  bucketExplanation: string;
}

export function nextRequestId(db: Database): string {
  db.requestSeq = (db.requestSeq || 1000) + 1;
  return `REQ-${db.requestSeq}`;
}

export function uid(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36).slice(-4);
  return `${prefix}-${ts}${rand}`;
}

export function appendAudit(
  db: Database,
  params: {
    actor: Pick<AppUser, "id" | "name" | "role"> | null;
    action: string;
    targetType: AuditTargetType;
    targetId: string | null;
    targetLabel: string;
    tool?: Pick<Tool, "id" | "name"> | null;
    result: AuditResult;
    reason?: string | null;
    details?: AuditDetails;
    at?: string;
  }
): AuditEvent {
  const event: AuditEvent = {
    id: uid("aud"),
    at: params.at ?? new Date().toISOString(),
    actorId: params.actor ? params.actor.id : null,
    actorName: params.actor ? params.actor.name : "System",
    actorRole: params.actor ? params.actor.role : "SYSTEM",
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId,
    targetLabel: params.targetLabel,
    toolId: params.tool?.id ?? null,
    toolName: params.tool?.name ?? null,
    result: params.result,
    reason: params.reason ?? null,
    details: scrubAuditDetails(params.details),
  };
  db.audit.unshift(event);
  return event;
}

export function pushNotification(
  db: Database,
  params: {
    recipientId: string;
    kind: NotificationKind;
    title: string;
    body: string;
    href?: string | null;
    at?: string;
  }
): void {
  const now = params.at ?? new Date().toISOString();
  const notifId = uid("ntf");
  db.notifications.unshift({
    id: notifId,
    at: now,
    recipientId: params.recipientId,
    kind: params.kind,
    title: params.title,
    body: params.body,
    href: params.href ?? null,
    readAt: null,
    emailed: db.settings.notifyByEmail,
  });

  if (db.settings.notifyByEmail) {
    const recipient = db.users.find((u) => u.id === params.recipientId);
    if (recipient) {
      db.outbox.unshift({
        id: uid("eml"),
        at: now,
        to: recipient.email,
        subject: `[${db.settings.companyName || "Access Hub"}] ${params.title}`,
        body: params.body,
        notificationId: notifId,
      });
    }
  }
}

/**
 * Classifies how a tool will be provisioned for a given access level.
 */
export function classifyProvisioningBucket(
  tool: Tool,
  level: AccessLevel,
  adminAlwaysRequiresApproval = true
): { bucket: ProvisioningBucket; explanation: string } {
  if (tool.accessMode === "NOT_CONNECTED" || tool.integration.status === "NOT_CONFIGURED") {
    return {
      bucket: "NOT_CONNECTED",
      explanation: "Integration is not configured yet. Configure a connector or switch to Manual mode.",
    };
  }

  const isSensitiveLevel = level === "ELEVATED" || (adminAlwaysRequiresApproval && level === "ADMIN");
  if (
    tool.accessMode === "APPROVAL_REQUIRED" ||
    tool.accessMode === "HYBRID" ||
    isSensitiveLevel
  ) {
    const afterApproval = canAutoProvisionTool(tool)
      ? "Automatically provisioned after approval"
      : "Creates a manual setup task for the Tool Admin after approval";
    return {
      bucket: "APPROVAL_REQUIRED",
      explanation: afterApproval,
    };
  }

  if (tool.accessMode === "MANUAL" || tool.provisioning === "MANUAL" || !canAutoProvisionTool(tool)) {
    return {
      bucket: "MANUAL",
      explanation: "An administrator completes this access change manually.",
    };
  }

  return {
    bucket: "AUTOMATIC",
    explanation: `Automatically provisioned via ${tool.integration.method}.`,
  };
}

/**
 * Finds the matching Access Profile for a Department + Role, plus the Company Default profile.
 */
export function findMatchingProfile(
  profiles: AccessProfile[],
  department: Department,
  jobRole: string
): AccessProfile | null {
  const exact = profiles.find(
    (p) => p.department === department && p.jobRole?.toLowerCase() === jobRole.toLowerCase()
  );
  if (exact) return exact;
  return profiles.find((p) => p.department === department && p.jobRole === null) ?? null;
}

/**
 * Resolves the complete recommended access plan for a Department + Role.
 */
export function resolveRecommendedAccess(
  db: Database,
  department: Department,
  jobRole: string
): {
  profile: AccessProfile | null;
  items: RecommendedAccessItem[];
} {
  const defaultProfile = db.profiles.find((p) => p.department === null) ?? null;
  const roleProfile = findMatchingProfile(db.profiles, department, jobRole);

  const byTool = new Map<
    string,
    {
      level: AccessLevel;
      vendorRole: string | null;
      source: GrantSource;
      reasonLabel: string;
      profileId: string | null;
    }
  >();

  if (defaultProfile) {
    for (const entry of defaultProfile.entries) {
      if (entry.level === "NO_ACCESS") continue;
      byTool.set(entry.toolId, {
        level: entry.level,
        vendorRole: entry.vendorRole,
        source: "COMPANY_DEFAULT",
        reasonLabel: "Default Company Access",
        profileId: defaultProfile.id,
      });
    }
  }

  if (roleProfile) {
    for (const entry of roleProfile.entries) {
      if (entry.level === "NO_ACCESS") {
        byTool.delete(entry.toolId);
        continue;
      }
      const existing = byTool.get(entry.toolId);
      if (
        !existing ||
        ACCESS_LEVEL_INFO[entry.level].rank >= ACCESS_LEVEL_INFO[existing.level].rank
      ) {
        byTool.set(entry.toolId, {
          level: entry.level,
          vendorRole: entry.vendorRole,
          source: "PROFILE",
          reasonLabel: `${roleProfile.name} Profile`,
          profileId: roleProfile.id,
        });
      }
    }
  }

  const items: RecommendedAccessItem[] = [];
  for (const [toolId, spec] of byTool.entries()) {
    const tool = db.tools.find((t) => t.id === toolId && !t.archived);
    if (!tool) continue;
    const vendorRole = spec.vendorRole ?? tool.vendorRoleMap[spec.level] ?? null;
    const { bucket, explanation } = classifyProvisioningBucket(
      tool,
      spec.level,
      db.settings.adminAlwaysRequiresApproval
    );
    items.push({
      toolId: tool.id,
      toolName: tool.name,
      category: tool.category,
      level: spec.level,
      vendorRole,
      source: spec.source,
      reasonLabel: spec.reasonLabel,
      profileId: spec.profileId,
      bucket,
      bucketExplanation: explanation,
    });
  }

  return { profile: roleProfile, items };
}

/**
 * Calculates how many accesses for an employee are ready vs total required.
 */
export function getEmployeeAccessReadiness(
  grants: AccessGrant[],
  employeeId: string
): {
  ready: number;
  total: number;
  pendingApprovals: number;
  manualPending: number;
  failed: number;
  scheduled: number;
} {
  const relevant = grants.filter(
    (g) =>
      g.employeeId === employeeId &&
      g.level !== "NO_ACCESS" &&
      g.status !== "REMOVED" &&
      g.status !== "REJECTED"
  );
  const ready = relevant.filter((g) => g.status === "ACTIVE").length;
  const pendingApprovals = relevant.filter((g) => g.status === "PENDING_APPROVAL").length;
  const manualPending = relevant.filter(
    (g) => g.status === "AWAITING_MANUAL" || g.status === "NOT_CONNECTED"
  ).length;
  const failed = relevant.filter((g) => g.status === "FAILED").length;
  const scheduled = relevant.filter((g) => g.status === "SCHEDULED").length;
  return {
    ready,
    total: relevant.length,
    pendingApprovals,
    manualPending,
    failed,
    scheduled,
  };
}

/**
 * Executes or schedules provisioning for a single Grant after it is authorised (either Automatic or post-Approval).
 */
export function executeOrQueueGrantProvisioning(
  db: Database,
  grant: AccessGrant,
  employee: Employee,
  tool: Tool,
  actor: Pick<AppUser, "id" | "name" | "role"> | null,
  options?: { scheduleForStartDate?: boolean }
): { status: AccessGrant["status"]; job?: AutomationJob; task?: Task } {
  const now = new Date().toISOString();
  const isFutureStart =
    options?.scheduleForStartDate &&
    new Date(employee.startDate).getTime() > new Date("2026-10-07T23:59:59Z").getTime();

  const bucketInfo = classifyProvisioningBucket(
    tool,
    grant.level,
    db.settings.adminAlwaysRequiresApproval
  );

  if (bucketInfo.bucket === "NOT_CONNECTED") {
    grant.status = "NOT_CONNECTED";
    grant.updatedAt = now;
    const task: Task = {
      id: uid("tsk"),
      type: "INTEGRATION_SETUP",
      title: `Configure ${tool.name} or manually provision ${fullName(employee)}`,
      description: `${tool.name} is not connected yet. Connect the integration or provision ${employee.email} (${grant.vendorRole ?? grant.level}) manually.`,
      employeeId: employee.id,
      toolId: tool.id,
      grantId: grant.id,
      jobId: null,
      requestId: grant.requestId,
      intent: "PROVISION",
      targetLevel: grant.level,
      assigneeId: tool.primaryAdminId ?? db.users.find((u) => u.role === "GLOBAL_ADMIN")?.id ?? null,
      status: "TODO",
      dueAt: employee.startDate,
      createdAt: now,
      createdById: actor?.id ?? null,
      completedAt: null,
      completedById: null,
      history: [{ at: now, byId: actor?.id ?? null, status: "TODO", note: "Created during onboarding." }],
    };
    db.tasks.unshift(task);
    return { status: grant.status, task };
  }

  // If tool is manual or cannot auto-provision, create a Manual Provisioning Task for the Tool Admin.
  if (!canAutoProvisionTool(tool)) {
    grant.status = "AWAITING_MANUAL";
    grant.updatedAt = now;
    const task: Task = {
      id: uid("tsk"),
      type: "MANUAL_PROVISION",
      title: `Set up ${tool.name} access for ${fullName(employee)}`,
      description:
        tool.manualInstructions ||
        `Invite ${employee.email} to ${tool.name} with role "${grant.vendorRole ?? grant.level}".`,
      employeeId: employee.id,
      toolId: tool.id,
      grantId: grant.id,
      jobId: null,
      requestId: grant.requestId,
      intent: "PROVISION",
      targetLevel: grant.level,
      assigneeId: tool.primaryAdminId ?? tool.backupAdminIds[0] ?? null,
      status: "TODO",
      dueAt: employee.startDate,
      createdAt: now,
      createdById: actor?.id ?? null,
      completedAt: null,
      completedById: null,
      history: [{ at: now, byId: actor?.id ?? null, status: "TODO", note: "Manual setup task created." }],
    };
    db.tasks.unshift(task);

    appendAudit(db, {
      actor: null,
      action: "Created Manual Task",
      targetType: "TASK",
      targetId: task.id,
      targetLabel: fullName(employee),
      tool,
      result: "SUCCESS",
      reason: grant.reasonLabel,
      details: {
        newValue: `${grant.level} (${grant.vendorRole ?? "Default"})`,
        requestId: grant.requestId,
        executionResult: `Assigned to Tool Admin for manual setup`,
      },
    });

    if (task.assigneeId) {
      pushNotification(db, {
        recipientId: task.assigneeId,
        kind: "TASK",
        title: `Manual setup required: ${tool.name} for ${fullName(employee)}`,
        body: `Grant ${grant.vendorRole ?? grant.level} access in ${tool.name}.`,
        href: "/tasks",
      });
    }

    return { status: grant.status, task };
  }

  if (isFutureStart) {
    grant.status = "SCHEDULED";
    grant.scheduledFor = `${employee.startDate}T09:00:00Z`;
    grant.updatedAt = now;
    const job: AutomationJob = {
      id: uid("job"),
      requestId: grant.requestId,
      grantId: grant.id,
      employeeId: employee.id,
      toolId: tool.id,
      operation: "CREATE_USER",
      level: grant.level,
      vendorRole: grant.vendorRole,
      status: "SCHEDULED",
      attempts: 0,
      scheduledFor: grant.scheduledFor,
      createdAt: now,
      createdById: actor?.id ?? null,
      startedAt: null,
      finishedAt: null,
      error: null,
      result: `Scheduled for ${employee.startDate} 09:00`,
      taskId: null,
    };
    db.jobs.unshift(job);
    return { status: grant.status, job };
  }

  // Run Automatic Connector
  const connector = getConnector(tool);
  const res = connector.createUser(employee, grant.level, grant.vendorRole);
  const job: AutomationJob = {
    id: uid("job"),
    requestId: grant.requestId,
    grantId: grant.id,
    employeeId: employee.id,
    toolId: tool.id,
    operation: "CREATE_USER",
    level: grant.level,
    vendorRole: grant.vendorRole,
    status: res.ok ? "SUCCEEDED" : "FAILED",
    attempts: 1,
    scheduledFor: null,
    createdAt: now,
    createdById: actor?.id ?? null,
    startedAt: now,
    finishedAt: now,
    error: res.ok
      ? null
      : {
          code: res.errorCode ?? "PROVISIONING_FAILURE",
          message: res.errorMessage ?? "Connector provisioning failed.",
          at: now,
        },
    result: res.ok ? (res.data ?? "Provisioned") : null,
    taskId: null,
  };
  db.jobs.unshift(job);

  if (res.ok) {
    grant.status = "ACTIVE";
    grant.activatedAt = now;
    grant.updatedAt = now;
    grant.lastUsedAt = now;
    appendAudit(db, {
      actor: null,
      action: "Provisioned Access",
      targetType: "EMPLOYEE",
      targetId: employee.id,
      targetLabel: fullName(employee),
      tool,
      result: "SUCCESS",
      reason: grant.reasonLabel,
      details: {
        newValue: `${grant.level} (${grant.vendorRole ?? "Standard"})`,
        requestId: grant.requestId,
        executionResult: res.data ?? "Connector succeeded",
      },
    });
  } else {
    // Rule 54: If external action fails, DO NOT mark complete. Display Provisioning Failed.
    grant.status = "FAILED";
    grant.updatedAt = now;
    appendAudit(db, {
      actor: null,
      action: "Provisioning Failed",
      targetType: "EMPLOYEE",
      targetId: employee.id,
      targetLabel: fullName(employee),
      tool,
      result: "FAILURE",
      reason: grant.reasonLabel,
      details: {
        newValue: `${grant.level} (${grant.vendorRole ?? "Standard"})`,
        requestId: grant.requestId,
        executionResult: res.errorMessage ?? "Connector failed",
      },
    });
  }

  return { status: grant.status, job };
}

/**
 * JOINER ENGINE (Sections 15 & 18):
 * Evaluates each requested tool, creates grants, runs automatic connectors, creates
 * approvals where required, creates manual setup tasks, and logs everything to Audit Log.
 */
export function startEmployeeOnboarding(
  db: Database,
  employeeId: string,
  requestedTools: Array<{
    toolId: string;
    level: AccessLevel;
    vendorRole?: string | null;
    source?: GrantSource;
    reasonLabel?: string;
    profileId?: string | null;
    exception?: AccessException | null;
  }>,
  actor: Pick<AppUser, "id" | "name" | "role">,
  options?: { scheduleForStartDate?: boolean }
): {
  requestId: string;
  automaticCount: number;
  approvalCount: number;
  manualCount: number;
  notConnectedCount: number;
  failedCount: number;
} {
  const employee = db.employees.find((e) => e.id === employeeId);
  if (!employee) throw new Error("Employee not found.");

  const now = new Date().toISOString();
  const requestId = nextRequestId(db);
  employee.onboardingStartedAt = now;

  let automaticCount = 0;
  let approvalCount = 0;
  let manualCount = 0;
  let notConnectedCount = 0;
  let failedCount = 0;

  appendAudit(db, {
    actor,
    action: "Started Onboarding",
    targetType: "EMPLOYEE",
    targetId: employee.id,
    targetLabel: fullName(employee),
    result: "SUCCESS",
    reason: `${employee.department} · ${employee.jobRole}`,
    details: {
      newValue: `${requestedTools.filter((t) => t.level !== "NO_ACCESS").length} tools in onboarding plan`,
      requestId,
    },
  });

  for (const item of requestedTools) {
    if (item.level === "NO_ACCESS") continue;
    const tool = db.tools.find((t) => t.id === item.toolId && !t.archived);
    if (!tool) continue;

    // Skip if employee already has an active/pending grant for this tool
    const existing = db.grants.find(
      (g) => g.employeeId === employee.id && g.toolId === tool.id && g.status !== "REMOVED"
    );
    if (existing) continue;

    const vendorRole = item.vendorRole ?? tool.vendorRoleMap[item.level] ?? null;
    const { bucket } = classifyProvisioningBucket(
      tool,
      item.level,
      db.settings.adminAlwaysRequiresApproval
    );

    const grant: AccessGrant = {
      id: uid("grt"),
      employeeId: employee.id,
      toolId: tool.id,
      level: item.level,
      vendorRole,
      status: "PROVISIONING",
      source: item.source ?? "PROFILE",
      reasonLabel: item.reasonLabel ?? `${employee.department} / ${employee.jobRole} Profile`,
      profileId: item.profileId ?? employee.profileId,
      exception: item.exception ?? null,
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

    if (bucket === "APPROVAL_REQUIRED") {
      grant.status = "PENDING_APPROVAL";
      const approval: Approval = {
        id: uid("apr"),
        requestId,
        grantId: grant.id,
        employeeId: employee.id,
        toolId: tool.id,
        level: grant.level,
        vendorRole: grant.vendorRole,
        changeType: "GRANT",
        reason: grant.reasonLabel,
        requestedById: actor.id,
        requestedAt: now,
        policy: tool.approvalPolicy,
        status: "PENDING",
        decisions: [],
        decidedAt: null,
      };
      db.approvals.unshift(approval);
      approvalCount++;

      for (const approverId of tool.approverIds) {
        pushNotification(db, {
          recipientId: approverId,
          kind: "APPROVAL",
          title: `${fullName(employee)} needs ${tool.name} approval`,
          body: `Requested ${grant.vendorRole ?? grant.level} (${grant.reasonLabel}).`,
          href: "/approvals",
        });
      }
      continue;
    }

    const res = executeOrQueueGrantProvisioning(db, grant, employee, tool, actor, options);
    if (res.status === "ACTIVE" || res.status === "SCHEDULED") {
      automaticCount++;
    } else if (res.status === "AWAITING_MANUAL") {
      manualCount++;
    } else if (res.status === "NOT_CONNECTED") {
      notConnectedCount++;
    } else if (res.status === "FAILED") {
      failedCount++;
    }
  }

  return {
    requestId,
    automaticCount,
    approvalCount,
    manualCount,
    notConnectedCount,
    failedCount,
  };
}

/**
 * APPROVAL ENGINE (Section 45):
 * Processes Approve or Reject on a pending Approval.
 * If Approved + Automatic -> provisions account via connector.
 * If Approved + Manual -> creates Manual Setup Task for Tool Admin.
 */
export function decideApproval(
  db: Database,
  approvalId: string,
  decision: "APPROVE" | "REJECT",
  actor: AppUser,
  comment?: string | null
): {
  approval: Approval;
  grant: AccessGrant;
  outcome: "APPROVED_AUTO" | "APPROVED_MANUAL" | "APPROVED_FAILED" | "AWAITING_SECOND_APPROVAL" | "REJECTED";
  task?: Task;
  job?: AutomationJob;
} {
  const approval = db.approvals.find((a) => a.id === approvalId);
  if (!approval) throw new Error("Approval request not found.");

  const grant = db.grants.find((g) => g.id === approval.grantId);
  if (!grant) throw new Error("Associated access grant not found.");

  const tool = db.tools.find((t) => t.id === approval.toolId);
  if (!tool) throw new Error("Tool not found.");

  const employee = db.employees.find((e) => e.id === approval.employeeId);
  if (!employee) throw new Error("Employee not found.");

  const perm = evaluateApprovalPermission(actor, approval, tool, employee, db.settings);
  if (!perm.allowed || !perm.capacity) {
    appendAudit(db, {
      actor,
      action: "Approval Denied (Unauthorised)",
      targetType: "APPROVAL",
      targetId: approval.id,
      targetLabel: fullName(employee),
      tool,
      result: "DENIED",
      reason: perm.reason ?? "Not authorised to approve this request.",
      details: { requestId: approval.requestId },
    });
    throw new Error(perm.reason ?? "You do not have permission to decide this approval.");
  }

  const now = new Date().toISOString();
  approval.decisions.push({
    userId: actor.id,
    decision,
    capacity: perm.capacity,
    at: now,
    comment: comment?.trim() || null,
  });

  if (decision === "REJECT") {
    approval.status = "REJECTED";
    approval.decidedAt = now;
    if (approval.changeType === "UPGRADE" && grant.pendingLevel) {
      grant.pendingLevel = null;
      grant.status = "ACTIVE";
    } else {
      grant.status = "REJECTED";
    }
    grant.updatedAt = now;

    appendAudit(db, {
      actor,
      action: "Rejected Access",
      targetType: "EMPLOYEE",
      targetId: employee.id,
      targetLabel: fullName(employee),
      tool,
      result: "SUCCESS",
      reason: comment?.trim() || approval.reason,
      details: {
        previousValue: "Pending Approval",
        newValue: "Rejected",
        approvedBy: actor.name,
        requestId: approval.requestId,
      },
    });

    return { approval, grant, outcome: "REJECTED" };
  }

  // Check if policy requires a second approval
  const approveCount = approval.decisions.filter((d) => d.decision === "APPROVE").length;
  const isTwoApprovals = approval.policy === "TWO_APPROVALS" || approval.policy === "TWO_APPROVERS";
  const isManagerAndAdmin = approval.policy === "MANAGER_AND_TOOL_ADMIN" || approval.policy === "MANAGER_AND_ADMIN";

  const needsMoreApprovals =
    (isTwoApprovals && approveCount < 2) ||
    (isManagerAndAdmin && approveCount < 2 && actor.role !== "GLOBAL_ADMIN");

  if (needsMoreApprovals) {
    appendAudit(db, {
      actor,
      action: "Recorded First Approval",
      targetType: "EMPLOYEE",
      targetId: employee.id,
      targetLabel: fullName(employee),
      tool,
      result: "PENDING",
      reason: approval.reason,
      details: {
        newValue: `1 of 2 approvals recorded`,
        approvedBy: actor.name,
        requestId: approval.requestId,
      },
    });
    return { approval, grant, outcome: "AWAITING_SECOND_APPROVAL" };
  }

  approval.status = "APPROVED";
  approval.decidedAt = now;

  if (approval.changeType === "UPGRADE" && grant.pendingLevel) {
    grant.level = grant.pendingLevel;
    grant.vendorRole = approval.vendorRole ?? tool.vendorRoleMap[grant.level] ?? null;
    grant.pendingLevel = null;
  }

  appendAudit(db, {
    actor,
    action: "Approved Access",
    targetType: "EMPLOYEE",
    targetId: employee.id,
    targetLabel: fullName(employee),
    tool,
    result: "SUCCESS",
    reason: approval.reason,
    details: {
      previousValue: "Pending Approval",
      newValue: `${grant.level} (${grant.vendorRole ?? "Standard"})`,
      approvedBy: actor.name,
      requestId: approval.requestId,
    },
  });

  const execRes = executeOrQueueGrantProvisioning(db, grant, employee, tool, actor);
  if (execRes.status === "ACTIVE" || execRes.status === "SCHEDULED") {
    return { approval, grant, outcome: "APPROVED_AUTO", job: execRes.job };
  }
  if (execRes.status === "FAILED") {
    return { approval, grant, outcome: "APPROVED_FAILED", job: execRes.job };
  }
  return { approval, grant, outcome: "APPROVED_MANUAL", task: execRes.task };
}

/**
 * MOVER / ROLE CHANGE DIFF ENGINE (Section 20):
 * Calculates additions, upgrades, downgrades, removals, unchanged tools, and exceptions needing review.
 */
export interface RoleChangeDiffItem {
  toolId: string;
  toolName: string;
  change: "ADD" | "UPGRADE" | "DOWNGRADE" | "REMOVE" | "UNCHANGED" | "EXCEPTION_REVIEW";
  currentLevel: AccessLevel;
  currentVendorRole: string | null;
  targetLevel: AccessLevel;
  targetVendorRole: string | null;
  grantId: string | null;
  exceptionReason: string | null;
  exceptionExpiresAt: string | null;
  bucket: ProvisioningBucket;
}

export interface RoleChangePreview {
  employeeId: string;
  oldDepartment: Department;
  oldJobRole: string;
  newDepartment: Department;
  newJobRole: string;
  newProfile: AccessProfile | null;
  additions: RoleChangeDiffItem[];
  removals: RoleChangeDiffItem[];
  unchanged: RoleChangeDiffItem[];
  exceptionsToReview: RoleChangeDiffItem[];
}

export function computeRoleChangeDiff(
  db: Database,
  employee: Employee,
  newDepartment: Department,
  newJobRole: string
): RoleChangePreview {
  const { profile: newProfile, items: recommended } = resolveRecommendedAccess(
    db,
    newDepartment,
    newJobRole
  );
  const recByTool = new Map(recommended.map((r) => [r.toolId, r]));

  const currentGrants = db.grants.filter(
    (g) =>
      g.employeeId === employee.id &&
      g.status !== "REMOVED" &&
      g.status !== "REJECTED" &&
      g.level !== "NO_ACCESS"
  );
  const currentByTool = new Map(currentGrants.map((g) => [g.toolId, g]));

  const additions: RoleChangeDiffItem[] = [];
  const removals: RoleChangeDiffItem[] = [];
  const unchanged: RoleChangeDiffItem[] = [];
  const exceptionsToReview: RoleChangeDiffItem[] = [];

  // 1. Evaluate current grants against new role
  for (const grant of currentGrants) {
    const tool = db.tools.find((t) => t.id === grant.toolId);
    if (!tool) continue;

    const rec = recByTool.get(grant.toolId);
    const { bucket } = classifyProvisioningBucket(
      tool,
      rec?.level ?? grant.level,
      db.settings.adminAlwaysRequiresApproval
    );

    if (grant.exception) {
      exceptionsToReview.push({
        toolId: tool.id,
        toolName: tool.name,
        change: "EXCEPTION_REVIEW",
        currentLevel: grant.level,
        currentVendorRole: grant.vendorRole,
        targetLevel: rec?.level ?? "NO_ACCESS",
        targetVendorRole: rec?.vendorRole ?? null,
        grantId: grant.id,
        exceptionReason: grant.exception.reason,
        exceptionExpiresAt: grant.exception.expiresAt,
        bucket,
      });
      continue;
    }

    if (!rec) {
      removals.push({
        toolId: tool.id,
        toolName: tool.name,
        change: "REMOVE",
        currentLevel: grant.level,
        currentVendorRole: grant.vendorRole,
        targetLevel: "NO_ACCESS",
        targetVendorRole: null,
        grantId: grant.id,
        exceptionReason: null,
        exceptionExpiresAt: null,
        bucket,
      });
      continue;
    }

    const currRank = ACCESS_LEVEL_INFO[grant.level].rank;
    const nextRank = ACCESS_LEVEL_INFO[rec.level].rank;

    if (nextRank > currRank) {
      additions.push({
        toolId: tool.id,
        toolName: tool.name,
        change: "UPGRADE",
        currentLevel: grant.level,
        currentVendorRole: grant.vendorRole,
        targetLevel: rec.level,
        targetVendorRole: rec.vendorRole,
        grantId: grant.id,
        exceptionReason: null,
        exceptionExpiresAt: null,
        bucket,
      });
    } else if (nextRank < currRank) {
      removals.push({
        toolId: tool.id,
        toolName: tool.name,
        change: "DOWNGRADE",
        currentLevel: grant.level,
        currentVendorRole: grant.vendorRole,
        targetLevel: rec.level,
        targetVendorRole: rec.vendorRole,
        grantId: grant.id,
        exceptionReason: null,
        exceptionExpiresAt: null,
        bucket,
      });
    } else {
      unchanged.push({
        toolId: tool.id,
        toolName: tool.name,
        change: "UNCHANGED",
        currentLevel: grant.level,
        currentVendorRole: grant.vendorRole,
        targetLevel: rec.level,
        targetVendorRole: rec.vendorRole,
        grantId: grant.id,
        exceptionReason: null,
        exceptionExpiresAt: null,
        bucket,
      });
    }
  }

  // 2. Evaluate newly recommended tools the employee does not currently have
  for (const rec of recommended) {
    if (currentByTool.has(rec.toolId)) continue;
    additions.push({
      toolId: rec.toolId,
      toolName: rec.toolName,
      change: "ADD",
      currentLevel: "NO_ACCESS",
      currentVendorRole: null,
      targetLevel: rec.level,
      targetVendorRole: rec.vendorRole,
      grantId: null,
      exceptionReason: null,
      exceptionExpiresAt: null,
      bucket: rec.bucket,
    });
  }

  return {
    employeeId: employee.id,
    oldDepartment: employee.department,
    oldJobRole: employee.jobRole,
    newDepartment,
    newJobRole,
    newProfile,
    additions,
    removals,
    unchanged,
    exceptionsToReview,
  };
}

/**
 * Applies a confirmed Mover / Role Change (Section 20).
 */
export function applyRoleChange(
  db: Database,
  employeeId: string,
  newDepartment: Department,
  newJobRole: string,
  newManagerId: string | null,
  exceptionDecisions: Record<string, "KEEP" | "REVOKE">,
  actor: AppUser
): {
  requestId: string;
  addedCount: number;
  removedCount: number;
  exceptionsRevokedCount: number;
} {
  const employee = db.employees.find((e) => e.id === employeeId);
  if (!employee) throw new Error("Employee not found.");

  const diff = computeRoleChangeDiff(db, employee, newDepartment, newJobRole);
  const now = new Date().toISOString();
  const requestId = nextRequestId(db);

  const oldRoleLabel = `${employee.department} · ${employee.jobRole}`;
  const newRoleLabel = `${newDepartment} · ${newJobRole}`;

  employee.department = newDepartment;
  employee.jobRole = newJobRole;
  if (newManagerId !== undefined) {
    employee.managerId = newManagerId;
  }
  employee.profileId = diff.newProfile?.id ?? null;
  employee.history.unshift({
    id: uid("hst"),
    at: now,
    kind: "ROLE_CHANGE",
    department: newDepartment,
    jobRole: newJobRole,
    managerId: employee.managerId,
    changedById: actor.id,
    note: `Role changed from ${oldRoleLabel} to ${newRoleLabel}.`,
  });

  appendAudit(db, {
    actor,
    action: "Changed Role",
    targetType: "EMPLOYEE",
    targetId: employee.id,
    targetLabel: fullName(employee),
    result: "SUCCESS",
    reason: `${oldRoleLabel} → ${newRoleLabel}`,
    details: {
      previousValue: oldRoleLabel,
      newValue: newRoleLabel,
      requestId,
    },
  });

  let addedCount = 0;
  let removedCount = 0;
  let exceptionsRevokedCount = 0;

  // 1. Process additions & upgrades
  const toOnboard: Array<{
    toolId: string;
    level: AccessLevel;
    vendorRole: string | null;
    reasonLabel: string;
    profileId: string | null;
  }> = [];

  for (const add of diff.additions) {
    const tool = db.tools.find((t) => t.id === add.toolId);
    if (!tool) continue;

    if (add.change === "ADD") {
      toOnboard.push({
        toolId: add.toolId,
        level: add.targetLevel,
        vendorRole: add.targetVendorRole,
        reasonLabel: `${diff.newProfile?.name ?? newRoleLabel} Profile`,
        profileId: diff.newProfile?.id ?? null,
      });
      addedCount++;
    } else if (add.change === "UPGRADE" && add.grantId) {
      const grant = db.grants.find((g) => g.id === add.grantId);
      if (!grant) continue;

      if (add.bucket === "APPROVAL_REQUIRED") {
        grant.pendingLevel = add.targetLevel;
        grant.status = "PENDING_APPROVAL";
        grant.updatedAt = now;
        db.approvals.unshift({
          id: uid("apr"),
          requestId,
          grantId: grant.id,
          employeeId: employee.id,
          toolId: tool.id,
          level: add.targetLevel,
          vendorRole: add.targetVendorRole,
          changeType: "UPGRADE",
          reason: `Role change upgrade (${newRoleLabel})`,
          requestedById: actor.id,
          requestedAt: now,
          policy: tool.approvalPolicy,
          status: "PENDING",
          decisions: [],
          decidedAt: null,
        });
      } else if (canAutoUpdateRoleTool(tool)) {
        const res = getConnector(tool).updateRole(employee, add.targetLevel, add.targetVendorRole);
        if (res.ok) {
          grant.level = add.targetLevel;
          grant.vendorRole = add.targetVendorRole;
          grant.reasonLabel = `${diff.newProfile?.name ?? newRoleLabel} Profile`;
          grant.updatedAt = now;
        }
      } else {
        db.tasks.unshift({
          id: uid("tsk"),
          type: "MANUAL_ROLE_CHANGE",
          title: `Update ${tool.name} role for ${fullName(employee)}`,
          description: `Change ${employee.email} from ${add.currentLevel} to ${add.targetLevel} (${add.targetVendorRole ?? "Standard"}).`,
          employeeId: employee.id,
          toolId: tool.id,
          grantId: grant.id,
          jobId: null,
          requestId,
          intent: "ROLE_CHANGE",
          targetLevel: add.targetLevel,
          assigneeId: tool.primaryAdminId,
          status: "TODO",
          dueAt: now.slice(0, 10),
          createdAt: now,
          createdById: actor.id,
          completedAt: null,
          completedById: null,
          history: [{ at: now, byId: actor.id, status: "TODO", note: "Role change upgrade task." }],
        });
      }
      addedCount++;
    }
  }

  if (toOnboard.length > 0) {
    for (const item of toOnboard) {
      const tool = db.tools.find((t) => t.id === item.toolId);
      if (!tool) continue;
      const { bucket } = classifyProvisioningBucket(
        tool,
        item.level,
        db.settings.adminAlwaysRequiresApproval
      );
      const grant: AccessGrant = {
        id: uid("grt"),
        employeeId: employee.id,
        toolId: tool.id,
        level: item.level,
        vendorRole: item.vendorRole,
        status: "PROVISIONING",
        source: "PROFILE",
        reasonLabel: item.reasonLabel,
        profileId: item.profileId,
        exception: null,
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

      if (bucket === "APPROVAL_REQUIRED") {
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
          reason: grant.reasonLabel,
          requestedById: actor.id,
          requestedAt: now,
          policy: tool.approvalPolicy,
          status: "PENDING",
          decisions: [],
          decidedAt: null,
        });
      } else {
        executeOrQueueGrantProvisioning(db, grant, employee, tool, actor);
      }
    }
  }

  // 2. Process removals & downgrades
  for (const rem of diff.removals) {
    if (!rem.grantId) continue;
    const grant = db.grants.find((g) => g.id === rem.grantId);
    const tool = db.tools.find((t) => t.id === rem.toolId);
    if (!grant || !tool) continue;

    if (rem.change === "DOWNGRADE") {
      if (canAutoUpdateRoleTool(tool)) {
        getConnector(tool).updateRole(employee, rem.targetLevel, rem.targetVendorRole);
        grant.level = rem.targetLevel;
        grant.vendorRole = rem.targetVendorRole;
        grant.reasonLabel = `${diff.newProfile?.name ?? newRoleLabel} Profile`;
        grant.updatedAt = now;
      } else {
        db.tasks.unshift({
          id: uid("tsk"),
          type: "MANUAL_ROLE_CHANGE",
          title: `Downgrade ${tool.name} role for ${fullName(employee)}`,
          description: `Reduce ${employee.email} from ${rem.currentLevel} to ${rem.targetLevel} following role change to ${newRoleLabel}.`,
          employeeId: employee.id,
          toolId: tool.id,
          grantId: grant.id,
          jobId: null,
          requestId,
          intent: "ROLE_CHANGE",
          targetLevel: rem.targetLevel,
          assigneeId: tool.primaryAdminId,
          status: "TODO",
          dueAt: now.slice(0, 10),
          createdAt: now,
          createdById: actor.id,
          completedAt: null,
          completedById: null,
          history: [{ at: now, byId: actor.id, status: "TODO", note: "Role change downgrade." }],
        });
      }
      removedCount++;
    } else if (rem.change === "REMOVE") {
      revokeSingleGrant(db, grant, employee, tool, actor, requestId, `Role change removal (${oldRoleLabel} → ${newRoleLabel})`);
      removedCount++;
    }
  }

  // 3. Process exceptions that the reviewer chose to REVOKE
  for (const exc of diff.exceptionsToReview) {
    if (!exc.grantId) continue;
    const decision = exceptionDecisions[exc.grantId] ?? "KEEP";
    if (decision === "REVOKE") {
      const grant = db.grants.find((g) => g.id === exc.grantId);
      const tool = db.tools.find((t) => t.id === exc.toolId);
      if (grant && tool) {
        revokeSingleGrant(db, grant, employee, tool, actor, requestId, "Exception revoked during role change");
        exceptionsRevokedCount++;
      }
    }
  }

  return {
    requestId,
    addedCount,
    removedCount,
    exceptionsRevokedCount,
  };
}

/**
 * Helper to revoke a single grant (either automatically via connector or by creating a manual removal task).
 */
export function revokeSingleGrant(
  db: Database,
  grant: AccessGrant,
  employee: Employee,
  tool: Tool,
  actor: Pick<AppUser, "id" | "name" | "role"> | null,
  requestId: string,
  reason: string
): { automatic: boolean; task?: Task } {
  const now = new Date().toISOString();

  if (canAutoDeprovisionTool(tool)) {
    const res = getConnector(tool).disableUser(employee);
    if (res.ok) {
      const prev = `${grant.level} (${grant.vendorRole ?? "Standard"})`;
      grant.status = "REMOVED";
      grant.removedAt = now;
      grant.updatedAt = now;
      appendAudit(db, {
        actor,
        action: "Revoked Access Automatically",
        targetType: "EMPLOYEE",
        targetId: employee.id,
        targetLabel: fullName(employee),
        tool,
        result: "SUCCESS",
        reason,
        details: {
          previousValue: prev,
          newValue: "Removed",
          requestId,
          executionResult: res.data ?? "Account disabled via connector",
        },
      });
      return { automatic: true };
    }
  }

  grant.status = "REMOVAL_PENDING";
  grant.updatedAt = now;
  const task: Task = {
    id: uid("tsk"),
    type: "MANUAL_DEPROVISION",
    title: `Remove ${tool.name} access for ${fullName(employee)}`,
    description: `Disable or remove ${employee.email} (${grant.vendorRole ?? grant.level}) in ${tool.name}. Reason: ${reason}.`,
    employeeId: employee.id,
    toolId: tool.id,
    grantId: grant.id,
    jobId: null,
    requestId,
    intent: "DEPROVISION",
    targetLevel: "NO_ACCESS",
    assigneeId: tool.primaryAdminId ?? tool.backupAdminIds[0] ?? null,
    status: "TODO",
    dueAt: employee.endDate ?? now.slice(0, 10),
    createdAt: now,
    createdById: actor?.id ?? null,
    completedAt: null,
    completedById: null,
    history: [{ at: now, byId: actor?.id ?? null, status: "TODO", note: reason }],
  };
  db.tasks.unshift(task);

  appendAudit(db, {
    actor,
    action: "Created Manual Removal Task",
    targetType: "TASK",
    targetId: task.id,
    targetLabel: fullName(employee),
    tool,
    result: "SUCCESS",
    reason,
    details: {
      previousValue: `${grant.level}`,
      newValue: "Manual Removal Needed",
      requestId,
    },
  });

  return { automatic: false, task };
}

/**
 * OFFBOARDING ENGINE (Section 21):
 * Previews and executes employee offboarding while preserving complete historical records.
 */
export interface OffboardingActionPreview {
  grantId: string;
  toolId: string;
  toolName: string;
  level: AccessLevel;
  vendorRole: string | null;
  actionType: "AUTO_DISABLE" | "AUTO_REMOVE" | "MANUAL_REMOVAL_TASK";
  actionLabel: string;
  supportsOwnershipTransfer: boolean;
}

export interface OffboardingImpactPreview {
  employee: Employee;
  automaticCount: number;
  manualTaskCount: number;
  pendingApprovalsToCancel: number;
  ownershipTransferTools: Array<{ toolId: string; toolName: string }>;
  actions: OffboardingActionPreview[];
}

export function previewOffboardingImpact(
  db: Database,
  employeeId: string
): OffboardingImpactPreview {
  const employee = db.employees.find((e) => e.id === employeeId);
  if (!employee) throw new Error("Employee not found.");

  const activeGrants = db.grants.filter(
    (g) =>
      g.employeeId === employee.id &&
      (g.status === "ACTIVE" ||
        g.status === "SCHEDULED" ||
        g.status === "AWAITING_MANUAL" ||
        g.status === "REMOVAL_PENDING")
  );

  const pendingApprovals = db.approvals.filter(
    (a) => a.employeeId === employee.id && a.status === "PENDING"
  );

  const actions: OffboardingActionPreview[] = [];
  const ownershipTransferTools: Array<{ toolId: string; toolName: string }> = [];
  let automaticCount = 0;
  let manualTaskCount = 0;

  for (const grant of activeGrants) {
    const tool = db.tools.find((t) => t.id === grant.toolId);
    if (!tool) continue;

    const auto = canAutoDeprovisionTool(tool);
    if (auto) {
      automaticCount++;
      const verb =
        tool.id === "google-workspace" || tool.id === "slack" || tool.id === "salesforce"
          ? "Disable automatically"
          : "Remove automatically";
      actions.push({
        grantId: grant.id,
        toolId: tool.id,
        toolName: tool.name,
        level: grant.level,
        vendorRole: grant.vendorRole,
        actionType: verb === "Disable automatically" ? "AUTO_DISABLE" : "AUTO_REMOVE",
        actionLabel: verb,
        supportsOwnershipTransfer: tool.supportsOwnershipTransfer,
      });
    } else {
      manualTaskCount++;
      actions.push({
        grantId: grant.id,
        toolId: tool.id,
        toolName: tool.name,
        level: grant.level,
        vendorRole: grant.vendorRole,
        actionType: "MANUAL_REMOVAL_TASK",
        actionLabel: "Manual removal task",
        supportsOwnershipTransfer: tool.supportsOwnershipTransfer,
      });
    }

    if (tool.supportsOwnershipTransfer) {
      ownershipTransferTools.push({ toolId: tool.id, toolName: tool.name });
    }
  }

  return {
    employee,
    automaticCount,
    manualTaskCount,
    pendingApprovalsToCancel: pendingApprovals.length,
    ownershipTransferTools,
    actions,
  };
}

export function executeOffboarding(
  db: Database,
  employeeId: string,
  options: {
    effectiveDate: string;
    effectiveTime: string;
    ownershipRecipientId: string | null;
    executeImmediately?: boolean;
  },
  actor: AppUser
): {
  requestId: string;
  disabledAutomatically: number;
  manualTasksCreated: number;
  cancelledApprovals: number;
  ownershipTasksCreated: number;
} {
  const employee = db.employees.find((e) => e.id === employeeId);
  if (!employee) throw new Error("Employee not found.");

  const now = new Date().toISOString();
  const effectiveAt = `${options.effectiveDate}T${options.effectiveTime || "18:00"}:00Z`;
  const requestId = nextRequestId(db);

  // Cancel all pending approvals for this employee
  let cancelledApprovals = 0;
  for (const apr of db.approvals) {
    if (apr.employeeId === employee.id && apr.status === "PENDING") {
      apr.status = "CANCELLED";
      apr.decidedAt = now;
      cancelledApprovals++;
      const g = db.grants.find((gr) => gr.id === apr.grantId);
      if (g && g.status === "PENDING_APPROVAL") {
        g.status = "REMOVED";
        g.removedAt = now;
      }
    }
  }

  const activeGrants = db.grants.filter(
    (g) =>
      g.employeeId === employee.id &&
      (g.status === "ACTIVE" || g.status === "SCHEDULED" || g.status === "AWAITING_MANUAL")
  );

  let disabledAutomatically = 0;
  let manualTasksCreated = 0;
  let ownershipTasksCreated = 0;

  for (const grant of activeGrants) {
    const tool = db.tools.find((t) => t.id === grant.toolId);
    if (!tool) continue;

    // Create content ownership transfer task if applicable (e.g. Notion, Google Drive)
    if (tool.supportsOwnershipTransfer && options.ownershipRecipientId) {
      const recipient = db.employees.find((e) => e.id === options.ownershipRecipientId);
      const recipientLabel = recipient ? fullName(recipient) : "designated recipient";
      db.tasks.unshift({
        id: uid("tsk"),
        type: "OWNERSHIP_TRANSFER",
        title: `Transfer ${tool.name} content ownership from ${fullName(employee)} to ${recipientLabel}`,
        description: `Transfer private/shared pages, drives, or workspaces owned by ${employee.email} to ${recipient?.email ?? recipientLabel}.`,
        employeeId: employee.id,
        toolId: tool.id,
        grantId: grant.id,
        jobId: null,
        requestId,
        intent: "OTHER",
        targetLevel: null,
        assigneeId: tool.primaryAdminId,
        status: "TODO",
        dueAt: options.effectiveDate,
        createdAt: now,
        createdById: actor.id,
        completedAt: null,
        completedById: null,
        history: [{ at: now, byId: actor.id, status: "TODO", note: "Offboarding ownership transfer." }],
      });
      ownershipTasksCreated++;
    }

    const res = revokeSingleGrant(
      db,
      grant,
      employee,
      tool,
      actor,
      requestId,
      `Employee offboarding (${options.effectiveDate})`
    );
    if (res.automatic) {
      disabledAutomatically++;
    } else {
      manualTasksCreated++;
    }
  }

  employee.endDate = options.effectiveDate;
  employee.status = "FORMER";
  employee.offboarding = {
    effectiveAt,
    initiatedById: actor.id,
    initiatedAt: now,
    ownershipRecipientId: options.ownershipRecipientId,
    requestId,
    completedAt: now,
  };
  employee.history.unshift({
    id: uid("hst"),
    at: now,
    kind: "OFFBOARDED",
    department: employee.department,
    jobRole: employee.jobRole,
    managerId: employee.managerId,
    changedById: actor.id,
    note: `Offboarded effective ${options.effectiveDate} ${options.effectiveTime}. ${disabledAutomatically} accounts disabled automatically, ${manualTasksCreated} manual tasks created.`,
  });

  appendAudit(db, {
    actor,
    action: "Offboarded Employee",
    targetType: "EMPLOYEE",
    targetId: employee.id,
    targetLabel: fullName(employee),
    result: "SUCCESS",
    reason: `Departure effective ${options.effectiveDate} ${options.effectiveTime}`,
    details: {
      previousValue: "Active / Leaving",
      newValue: "Former Employee (Archived)",
      requestId,
      executionResult: `${disabledAutomatically} auto-disabled, ${manualTasksCreated} manual removal tasks, ${cancelledApprovals} approvals cancelled`,
    },
  });

  return {
    requestId,
    disabledAutomatically,
    manualTasksCreated,
    cancelledApprovals,
    ownershipTasksCreated,
  };
}

/**
 * REPLACEMENT EMPLOYEE ENGINE (Section 22):
 * Creates a clean baseline draft from a leaving/former employee's Department + Role + Standard Access Profile,
 * while refusing to copy temporary permissions, personal exceptions, or elevated admin overrides.
 */
export function buildReplacementSpec(
  db: Database,
  sourceEmployeeId: string
): {
  sourceEmployee: Employee;
  department: Department;
  jobRole: string;
  managerId: string | null;
  location: string;
  recommended: RecommendedAccessItem[];
  recommendedAccess: RecommendedAccessItem[];
  skippedExceptions: Array<{ toolName: string; level: AccessLevel; reason: string }>;
  excludedExceptionCount: number;
} {
  const sourceEmployee = db.employees.find((e) => e.id === sourceEmployeeId);
  if (!sourceEmployee) throw new Error("Source employee not found.");

  const { items: recommended } = resolveRecommendedAccess(
    db,
    sourceEmployee.department,
    sourceEmployee.jobRole
  );
  const recMap = new Map(recommended.map((r) => [r.toolId, r]));

  const sourceGrants = db.grants.filter((g) => g.employeeId === sourceEmployee.id);
  const skippedExceptions: Array<{ toolName: string; level: AccessLevel; reason: string }> = [];

  for (const g of sourceGrants) {
    const tool = db.tools.find((t) => t.id === g.toolId);
    const toolName = tool?.name ?? g.toolId;
    const rec = recMap.get(g.toolId);

    const isPersonalException =
      g.exception !== null ||
      g.source === "TEMPORARY" ||
      g.source === "ADMIN_EXCEPTION" ||
      g.source === "MANAGER_REQUEST" ||
      (g.level === "ADMIN" && rec?.level !== "ADMIN") ||
      (g.level === "ELEVATED" && rec?.level !== "ELEVATED");

    if (isPersonalException) {
      skippedExceptions.push({
        toolName,
        level: g.level,
        reason: g.exception?.reason ?? g.reasonLabel,
      });
    }
  }

  return {
    sourceEmployee,
    department: sourceEmployee.department,
    jobRole: sourceEmployee.jobRole,
    managerId: sourceEmployee.managerId,
    location: sourceEmployee.location,
    recommended,
    recommendedAccess: recommended,
    skippedExceptions,
    excludedExceptionCount: skippedExceptions.length,
  };
}

/**
 * DAY 7 REVIEW ENGINE (Section 19):
 * Evaluates post-onboarding accuracy:
 * - Missing required access
 * - Unresolved manual tasks
 * - Pending approvals
 * - Incorrect access
 * - Potentially unused access
 */
export interface Day7CheckReport {
  employeeId: string;
  missingRequiredAccess: Array<{ toolId: string; toolName: string; expectedLevel: AccessLevel }>;
  unresolvedManualTasks: Task[];
  pendingApprovals: Approval[];
  failedAutomations: AccessGrant[];
  incorrectAccess: Array<{ grantId: string; toolName: string; actualLevel: AccessLevel; expectedLevel: AccessLevel }>;
  potentiallyUnusedAccess: Array<{ grantId: string; toolName: string; level: AccessLevel; lastUsedAt: string | null }>;
  isAllClear: boolean;
  activeToolsCount: number;
  pendingApprovalCount: number;
  pendingManualCount: number;
  failedCount: number;
  missingRecommendedToolIds: string[];
  allReady: boolean;
}

export function evaluateDay7Review(db: Database, employeeId: string): Day7CheckReport {
  const employee = db.employees.find((e) => e.id === employeeId);
  if (!employee) throw new Error("Employee not found.");

  const { items: expected } = resolveRecommendedAccess(
    db,
    employee.department,
    employee.jobRole
  );
  const empGrants = db.grants.filter(
    (g) => g.employeeId === employee.id && g.status !== "REMOVED" && g.status !== "REJECTED"
  );

  const missingRequiredAccess: Day7CheckReport["missingRequiredAccess"] = [];
  const incorrectAccess: Day7CheckReport["incorrectAccess"] = [];

  for (const exp of expected) {
    const grant = empGrants.find((g) => g.toolId === exp.toolId);
    if (!grant) {
      missingRequiredAccess.push({
        toolId: exp.toolId,
        toolName: exp.toolName,
        expectedLevel: exp.level,
      });
    } else if (grant.level !== exp.level && !grant.exception) {
      incorrectAccess.push({
        grantId: grant.id,
        toolName: exp.toolName,
        actualLevel: grant.level,
        expectedLevel: exp.level,
      });
    }
  }

  const unresolvedManualTasks = db.tasks.filter(
    (t) =>
      t.employeeId === employee.id &&
      (t.status === "TODO" || t.status === "IN_PROGRESS" || t.status === "BLOCKED")
  );
  const pendingApprovals = db.approvals.filter(
    (a) => a.employeeId === employee.id && a.status === "PENDING"
  );
  const failedAutomations = empGrants.filter((g) => g.status === "FAILED");
  const activeToolsCount = empGrants.filter((g) => g.status === "ACTIVE").length;

  const potentiallyUnusedAccess: Day7CheckReport["potentiallyUnusedAccess"] = [];
  for (const g of empGrants) {
    if (g.status === "ACTIVE" && !g.lastUsedAt) {
      const tool = db.tools.find((t) => t.id === g.toolId);
      potentiallyUnusedAccess.push({
        grantId: g.id,
        toolName: tool?.name ?? g.toolId,
        level: g.level,
        lastUsedAt: null,
      });
    }
  }

  const isAllClear =
    missingRequiredAccess.length === 0 &&
    unresolvedManualTasks.length === 0 &&
    pendingApprovals.length === 0 &&
    failedAutomations.length === 0 &&
    incorrectAccess.length === 0;

  return {
    employeeId,
    missingRequiredAccess,
    unresolvedManualTasks,
    pendingApprovals,
    failedAutomations,
    incorrectAccess,
    potentiallyUnusedAccess,
    isAllClear,
    activeToolsCount,
    pendingApprovalCount: pendingApprovals.length,
    pendingManualCount: unresolvedManualTasks.length,
    failedCount: failedAutomations.length,
    missingRecommendedToolIds: missingRequiredAccess.map((m) => m.toolId),
    allReady: isAllClear,
  };
}

/**
 * FAILED AUTOMATION RECOVERY (Section 54 & Flow 7):
 * - Retry failed connector provisioning
 * - Or convert failed automation to a Manual Task for the Tool Admin
 */
export function retryFailedGrantProvisioning(
  db: Database,
  grantId: string,
  actor: AppUser
): { ok: boolean; message: string } {
  const grant = db.grants.find((g) => g.id === grantId);
  if (!grant) throw new Error("Access grant not found.");
  const employee = db.employees.find((e) => e.id === grant.employeeId);
  const tool = db.tools.find((t) => t.id === grant.toolId);
  if (!employee || !tool) throw new Error("Employee or tool not found.");

  const now = new Date().toISOString();
  const res = getConnector(tool).createUser(employee, grant.level, grant.vendorRole);

  const existingJob = db.jobs.find((j) => j.grantId === grant.id);
  if (existingJob) {
    existingJob.attempts += 1;
    existingJob.startedAt = now;
    existingJob.finishedAt = now;
    existingJob.status = res.ok ? "SUCCEEDED" : "FAILED";
    existingJob.error = res.ok
      ? null
      : {
          code: res.errorCode ?? "PROVISIONING_FAILURE",
          message: res.errorMessage ?? "Provisioning failed on retry.",
          at: now,
        };
    existingJob.result = res.ok ? (res.data ?? "Provisioned on retry") : null;
  }

  if (res.ok) {
    grant.status = "ACTIVE";
    grant.activatedAt = now;
    grant.updatedAt = now;
    grant.lastUsedAt = now;

    appendAudit(db, {
      actor,
      action: "Retried Provisioning (Succeeded)",
      targetType: "EMPLOYEE",
      targetId: employee.id,
      targetLabel: fullName(employee),
      tool,
      result: "SUCCESS",
      reason: "Connector retry succeeded",
      details: {
        previousValue: "Provisioning Failed",
        newValue: "Active",
        requestId: grant.requestId,
        executionResult: res.data ?? "Provisioned",
      },
    });
    return { ok: true, message: res.data ?? `Provisioned ${tool.name} for ${fullName(employee)}.` };
  }

  grant.status = "FAILED";
  grant.updatedAt = now;
  appendAudit(db, {
    actor,
    action: "Retried Provisioning (Failed)",
    targetType: "EMPLOYEE",
    targetId: employee.id,
    targetLabel: fullName(employee),
    tool,
    result: "FAILURE",
    reason: res.errorMessage ?? "Connector failed again",
    details: {
      previousValue: "Provisioning Failed",
      newValue: "Provisioning Failed",
      requestId: grant.requestId,
      executionResult: res.errorMessage,
    },
  });

  return { ok: false, message: res.errorMessage ?? "Provisioning failed." };
}

export function convertFailedGrantToManualTask(
  db: Database,
  grantId: string,
  actor: AppUser
): Task {
  const grant = db.grants.find((g) => g.id === grantId);
  if (!grant) throw new Error("Access grant not found.");
  const employee = db.employees.find((e) => e.id === grant.employeeId);
  const tool = db.tools.find((t) => t.id === grant.toolId);
  if (!employee || !tool) throw new Error("Employee or tool not found.");

  const now = new Date().toISOString();
  grant.status = "AWAITING_MANUAL";
  grant.updatedAt = now;

  const existingJob = db.jobs.find((j) => j.grantId === grant.id);
  const task: Task = {
    id: uid("tsk"),
    type: "FAILED_AUTOMATION",
    title: `Manual fallback: Provision ${tool.name} for ${fullName(employee)}`,
    description: `Automated provisioning failed (${existingJob?.error?.message ?? "API error"}). Please invite ${employee.email} to ${tool.name} with role "${grant.vendorRole ?? grant.level}" manually.`,
    employeeId: employee.id,
    toolId: tool.id,
    grantId: grant.id,
    jobId: existingJob?.id ?? null,
    requestId: grant.requestId,
    intent: "PROVISION",
    targetLevel: grant.level,
    assigneeId: tool.primaryAdminId ?? tool.backupAdminIds[0] ?? actor.id,
    status: "TODO",
    dueAt: now.slice(0, 10),
    createdAt: now,
    createdById: actor.id,
    completedAt: null,
    completedById: null,
    history: [
      {
        at: now,
        byId: actor.id,
        status: "TODO",
        note: "Converted failed automation to manual provisioning task.",
      },
    ],
  };
  db.tasks.unshift(task);
  if (existingJob) {
    existingJob.status = "NEEDS_MANUAL_ACTION";
    existingJob.taskId = task.id;
  }

  appendAudit(db, {
    actor,
    action: "Converted Failed Automation to Manual Task",
    targetType: "TASK",
    targetId: task.id,
    targetLabel: fullName(employee),
    tool,
    result: "SUCCESS",
    reason: "Manual fallback triggered after connector failure",
    details: {
      previousValue: "Provisioning Failed",
      newValue: "Manual Setup Needed",
      requestId: grant.requestId,
    },
  });

  return task;
}
