import type {
  Approval,
  AppUser,
  Employee,
  Settings,
  SystemRole,
  Task,
  Tool,
} from "@/lib/domain/types";

export class AuthorizationError extends Error {
  public readonly code = "FORBIDDEN";
  constructor(message = "You do not have permission to perform this action.") {
    super(message);
    this.name = "AuthorizationError";
  }
}

export function isReadOnlyRole(role: SystemRole): boolean {
  return role === "VIEWER";
}

export function canManageSystemAdmins(user: Pick<AppUser, "role" | "status">): boolean {
  return user.status === "ACTIVE" && user.role === "GLOBAL_ADMIN";
}

export function canManageSecuritySettings(user: Pick<AppUser, "role" | "status">): boolean {
  return user.status === "ACTIVE" && user.role === "GLOBAL_ADMIN";
}

export function canCreateEmployee(user: Pick<AppUser, "role" | "status">): boolean {
  return user.status === "ACTIVE" && (user.role === "GLOBAL_ADMIN" || user.role === "HR_ADMIN");
}

export function canEditEmployee(user: Pick<AppUser, "role" | "status">): boolean {
  return user.status === "ACTIVE" && (user.role === "GLOBAL_ADMIN" || user.role === "HR_ADMIN");
}

export function canInitiateOnboarding(user: Pick<AppUser, "role" | "status">): boolean {
  return user.status === "ACTIVE" && (user.role === "GLOBAL_ADMIN" || user.role === "HR_ADMIN");
}

export function canInitiateRoleChange(user: Pick<AppUser, "role" | "status">): boolean {
  return user.status === "ACTIVE" && (user.role === "GLOBAL_ADMIN" || user.role === "HR_ADMIN");
}

export function canInitiateOffboarding(user: Pick<AppUser, "role" | "status">): boolean {
  return user.status === "ACTIVE" && (user.role === "GLOBAL_ADMIN" || user.role === "HR_ADMIN");
}

export function canManageAccessProfiles(user: Pick<AppUser, "role" | "status">): boolean {
  return user.status === "ACTIVE" && user.role === "GLOBAL_ADMIN";
}

export function canAddNewTool(user: Pick<AppUser, "role" | "status">): boolean {
  return user.status === "ACTIVE" && user.role === "GLOBAL_ADMIN";
}

export function canDeleteCustomTool(user: Pick<AppUser, "role" | "status">): boolean {
  return user.status === "ACTIVE" && user.role === "GLOBAL_ADMIN";
}

export function isToolAdminFor(user: Pick<AppUser, "id" | "role" | "status">, tool: Tool): boolean {
  if (user.status !== "ACTIVE") return false;
  if (user.role === "GLOBAL_ADMIN") return true;
  if (user.role !== "TOOL_ADMIN") return false;
  return tool.primaryAdminId === user.id || tool.backupAdminIds.includes(user.id);
}

export function canConfigureToolSettings(user: Pick<AppUser, "id" | "role" | "status">, tool: Tool): boolean {
  return isToolAdminFor(user, tool);
}

/**
 * HR Admin and Manager cannot view or rotate protected connector credentials.
 * Global Admin can manage all connectors; Tool Admin can test/reconnect authorised tools.
 */
export function canTestOrReconnectIntegration(user: Pick<AppUser, "id" | "role" | "status">, tool: Tool): boolean {
  return isToolAdminFor(user, tool);
}

export function canRotateOrDisconnectSecrets(user: Pick<AppUser, "id" | "role" | "status">): boolean {
  return user.status === "ACTIVE" && user.role === "GLOBAL_ADMIN";
}

export function isManagerOf(user: Pick<AppUser, "id" | "employeeId" | "role">, employee: Employee): boolean {
  if (!employee.managerId) return false;
  return employee.managerId === user.employeeId || employee.managerId === user.id;
}

export function canRequestAdditionalAccess(
  user: Pick<AppUser, "id" | "employeeId" | "role" | "status">,
  employee: Employee
): boolean {
  if (user.status !== "ACTIVE") return false;
  if (user.role === "GLOBAL_ADMIN" || user.role === "HR_ADMIN") return true;
  if (user.role === "MANAGER") return isManagerOf(user, employee);
  return false;
}

/**
 * Strict HR document permissions (Rule 23):
 * - HR Admin & Global Admin: Allowed (view + upload/remove)
 * - Tool Admin: No access to HR contracts
 * - Manager: No access to HR contracts
 * - Viewer / Auditor: Depends on configured policy (settings.viewerDocumentPolicy)
 */
export function canViewEmployeeDocuments(
  user: Pick<AppUser, "role" | "status">,
  settings: Pick<Settings, "viewerDocumentPolicy">
): boolean {
  if (user.status !== "ACTIVE") return false;
  if (user.role === "GLOBAL_ADMIN" || user.role === "HR_ADMIN") return true;
  if (user.role === "VIEWER") return settings.viewerDocumentPolicy === "METADATA";
  return false;
}

export function canManageEmployeeDocuments(user: Pick<AppUser, "role" | "status">): boolean {
  if (user.status !== "ACTIVE") return false;
  return user.role === "GLOBAL_ADMIN" || user.role === "HR_ADMIN";
}

/**
 * Determines whether a user can approve or reject a given pending Approval.
 */
export function evaluateApprovalPermission(
  user: Pick<AppUser, "id" | "employeeId" | "role" | "status">,
  approval: Approval,
  tool: Tool,
  employee: Employee,
  settings: Pick<Settings, "requireSeparationOfDuties">
): { allowed: boolean; capacity: "GLOBAL_ADMIN" | "TOOL_APPROVER" | "MANAGER" | null; reason?: string } {
  if (user.status !== "ACTIVE") {
    return { allowed: false, capacity: null, reason: "Account is not active." };
  }
  if (user.role === "VIEWER" || user.role === "HR_ADMIN") {
    return {
      allowed: false,
      capacity: null,
      reason: `${user.role === "VIEWER" ? "Viewer / Auditor" : "P&C / HR Admin"} accounts cannot approve tool access requests.`,
    };
  }
  if (approval.status !== "PENDING") {
    return { allowed: false, capacity: null, reason: "This approval has already been decided." };
  }
  if (approval.decisions.some((d) => d.userId === user.id)) {
    return { allowed: false, capacity: null, reason: "You have already recorded a decision on this request." };
  }
  if (settings.requireSeparationOfDuties && approval.requestedById === user.id) {
    return {
      allowed: false,
      capacity: null,
      reason: "Separation of duties requires a different approver than the requester.",
    };
  }

  const isDesignatedApprover =
    tool.approverIds.includes(user.id) ||
    tool.primaryAdminId === user.id ||
    tool.backupAdminIds.includes(user.id);
  const isManager = isManagerOf(user, employee);

  if (approval.policy === "GLOBAL_ADMIN_ONLY") {
    if (user.role === "GLOBAL_ADMIN") {
      return { allowed: true, capacity: "GLOBAL_ADMIN" };
    }
    return { allowed: false, capacity: null, reason: "Only Global Administrators can approve this request." };
  }

  if ((approval.policy === "SPECIFIC" || approval.policy === "SPECIFIC_ADMIN") && tool.specificApproverId) {
    if (user.id === tool.specificApproverId || user.role === "GLOBAL_ADMIN") {
      return {
        allowed: true,
        capacity: user.role === "GLOBAL_ADMIN" ? "GLOBAL_ADMIN" : "TOOL_APPROVER",
      };
    }
    return { allowed: false, capacity: null, reason: "Only the designated specific approver can approve this tool." };
  }

  if (approval.policy === "MANAGER_AND_TOOL_ADMIN") {
    const hasManagerApproval = approval.decisions.some((d) => d.capacity === "MANAGER" && d.decision === "APPROVE");
    const hasToolApproval = approval.decisions.some(
      (d) => (d.capacity === "TOOL_APPROVER" || d.capacity === "GLOBAL_ADMIN") && d.decision === "APPROVE"
    );
    if (isManager && !hasManagerApproval) {
      return { allowed: true, capacity: "MANAGER" };
    }
    if ((isDesignatedApprover || user.role === "GLOBAL_ADMIN") && !hasToolApproval) {
      return {
        allowed: true,
        capacity: user.role === "GLOBAL_ADMIN" ? "GLOBAL_ADMIN" : "TOOL_APPROVER",
      };
    }
    return {
      allowed: false,
      capacity: null,
      reason: "Requires both the employee's Manager and the Tool Admin.",
    };
  }

  if (user.role === "GLOBAL_ADMIN") {
    return { allowed: true, capacity: "GLOBAL_ADMIN" };
  }
  if (isDesignatedApprover) {
    return { allowed: true, capacity: "TOOL_APPROVER" };
  }
  if (user.role === "MANAGER" && isManager && tool.allowManagerApproval) {
    return { allowed: true, capacity: "MANAGER" };
  }

  return {
    allowed: false,
    capacity: null,
    reason: "You are not an authorised approver for this tool or team.",
  };
}

export function canActOnTask(
  user: Pick<AppUser, "id" | "role" | "status">,
  task: Task,
  tool: Tool | null
): boolean {
  if (user.status !== "ACTIVE") return false;
  if (user.role === "GLOBAL_ADMIN") return true;
  if (user.role === "VIEWER" || user.role === "MANAGER") return false;
  if (task.assigneeId === user.id) return true;
  if (tool && isToolAdminFor(user, tool)) return true;
  return false;
}

export function canRunAccessReview(user: Pick<AppUser, "role" | "status">): boolean {
  if (user.status !== "ACTIVE") return false;
  return user.role === "GLOBAL_ADMIN" || user.role === "TOOL_ADMIN" || user.role === "HR_ADMIN";
}

export function canViewEmployee(
  user: Pick<AppUser, "id" | "employeeId" | "role">,
  employee: Employee
): boolean {
  if (user.role === "MANAGER") {
    return (
      employee.managerId === user.employeeId ||
      employee.managerId === user.id ||
      employee.id === user.employeeId
    );
  }
  return true;
}

export function filterVisibleEmployees(
  user: Pick<AppUser, "id" | "employeeId" | "role">,
  employees: Employee[]
): Employee[] {
  return employees.filter((e) => canViewEmployee(user, e));
}

export const getVisibleEmployees = filterVisibleEmployees;

export function assertAuthorized(condition: boolean, message?: string): void {
  if (!condition) {
    throw new AuthorizationError(message);
  }
}
