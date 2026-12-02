import type { ConnectionMethod } from "@/lib/catalogue";
import type {
  ApprovalPolicy,
  Department,
  DocumentKind,
  MockScenario,
  ProfileEntry,
  ReviewDecision,
  ReviewType,
  SystemRole,
  TaskStatus,
  Tool,
} from "@/lib/domain/types";
import {
  applyServerBundle,
  markUnauthenticated,
  type ClientWorkspaceBundle,
} from "@/lib/db/store";

export interface ActionResponse<T = undefined> {
  ok: boolean;
  message: string;
  data?: T;
}

async function callServerAction<T = undefined>(
  action: string,
  args: unknown[] = []
): Promise<ActionResponse<T>> {
  try {
    const res = await fetch("/api/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ action, args }),
    });
    if (res.status === 401) {
      markUnauthenticated();
      return { ok: false, message: "Session expired. Please sign in again." };
    }
    const json = (await res.json()) as {
      ok: boolean;
      message: string;
      data?: T;
      bundle?: ClientWorkspaceBundle;
    };
    if (json.bundle) {
      applyServerBundle(json.bundle);
    }
    return {
      ok: Boolean(json.ok),
      message: json.message || (json.ok ? "Completed." : "Action failed."),
      data: json.data,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Network error while saving changes.",
    };
  }
}

export async function createAndOnboardEmployeeAction(
  rawInput: unknown
): Promise<ActionResponse<{ employeeId: string }>> {
  return callServerAction<{ employeeId: string }>("createAndOnboardEmployee", [rawInput]);
}

export async function applyEmployeeRoleChangeAction(
  rawInput: unknown
): Promise<ActionResponse> {
  return callServerAction("applyEmployeeRoleChange", [rawInput]);
}

export async function offboardEmployeeAction(
  rawInput: unknown
): Promise<ActionResponse> {
  return callServerAction("offboardEmployee", [rawInput]);
}

export async function completeDay7ReviewAction(
  employeeId: string,
  provisionMissingTools: boolean
): Promise<ActionResponse> {
  return callServerAction("completeDay7Review", [employeeId, provisionMissingTools]);
}

export async function requestAccessExceptionAction(
  rawInput: unknown
): Promise<ActionResponse> {
  return callServerAction("requestAccessException", [rawInput]);
}

export async function revokeSingleGrantAction(
  grantId: string,
  reason: string
): Promise<ActionResponse> {
  return callServerAction("revokeSingleGrant", [grantId, reason]);
}

export async function retryFailedProvisioningAction(
  grantId: string
): Promise<ActionResponse> {
  return callServerAction("retryFailedProvisioning", [grantId]);
}

export async function convertFailedToManualTaskAction(
  grantId: string
): Promise<ActionResponse> {
  return callServerAction("convertFailedToManualTask", [grantId]);
}

export async function updateEmployeeAvatarAction(
  employeeId: string,
  photoDataUrl: string | null
): Promise<ActionResponse> {
  return callServerAction("updateEmployeeAvatar", [employeeId, photoDataUrl]);
}

export async function uploadEmployeeDocumentAction(
  employeeId: string,
  kind: DocumentKind,
  fileName: string,
  sizeBytes: number
): Promise<ActionResponse> {
  return callServerAction("uploadEmployeeDocument", [employeeId, kind, fileName, sizeBytes]);
}

export async function deleteEmployeeDocumentAction(
  documentId: string
): Promise<ActionResponse> {
  return callServerAction("deleteEmployeeDocument", [documentId]);
}

export async function decideApprovalAction(
  approvalId: string,
  decision: "APPROVE" | "REJECT",
  comment?: string
): Promise<ActionResponse> {
  return callServerAction("decideApproval", [approvalId, decision, comment]);
}

export async function updateTaskStatusAction(
  taskId: string,
  newStatus: TaskStatus,
  note?: string
): Promise<ActionResponse> {
  return callServerAction("updateTaskStatus", [taskId, newStatus, note]);
}

export async function reassignTaskAction(
  taskId: string,
  newAssigneeId: string
): Promise<ActionResponse> {
  return callServerAction("reassignTask", [taskId, newAssigneeId]);
}

export async function addCatalogueToolAction(
  rawInput: unknown
): Promise<ActionResponse<{ toolId: string }>> {
  return callServerAction<{ toolId: string }>("addCatalogueTool", [rawInput]);
}

export async function addCustomToolAction(
  rawInput: unknown
): Promise<ActionResponse<{ toolId: string }>> {
  return callServerAction<{ toolId: string }>("addCustomTool", [rawInput]);
}

export async function updateToolConfigurationAction(params: {
  toolId: string;
  accessMode: Tool["accessMode"];
  provisioning: Tool["provisioning"];
  approvalPolicy: ApprovalPolicy;
  primaryAdminId: string;
  backupAdminIds: string[];
  approverIds: string[];
  purchasedSeats: number | null;
  manualInstructions: string;
  vendorRoleMap: Partial<Record<"NO_ACCESS" | "VIEW_ONLY" | "STANDARD" | "ELEVATED" | "ADMIN", string>>;
}): Promise<ActionResponse> {
  return callServerAction("updateToolConfiguration", [params]);
}

export async function testToolConnectionAction(
  toolId: string
): Promise<ActionResponse> {
  return callServerAction("testToolConnection", [toolId]);
}

export async function reconnectToolIntegrationAction(params: {
  toolId: string;
  method: ConnectionMethod;
  apiUrl?: string | null;
  secretToken?: string | null;
}): Promise<ActionResponse> {
  return callServerAction("reconnectToolIntegration", [params]);
}

export async function rotateToolCredentialsAction(
  toolId: string,
  newSecret?: string
): Promise<ActionResponse> {
  return callServerAction("rotateToolCredentials", [toolId, newSecret]);
}

export async function disconnectToolIntegrationAction(
  toolId: string
): Promise<ActionResponse> {
  return callServerAction("disconnectToolIntegration", [toolId]);
}

export async function setToolMockScenarioAction(
  toolId: string,
  scenario: MockScenario
): Promise<ActionResponse> {
  return callServerAction("setToolMockScenario", [toolId, scenario]);
}

export async function deleteCustomToolAction(
  toolId: string
): Promise<ActionResponse> {
  return callServerAction("deleteCustomTool", [toolId]);
}

export async function updateAccessProfileAction(params: {
  profileId: string;
  name: string;
  description: string;
  entries: ProfileEntry[];
  applyToExistingEmployees: boolean;
}): Promise<ActionResponse> {
  return callServerAction("updateAccessProfile", [params]);
}

export async function createAccessProfileAction(params: {
  name: string;
  department: Department | null;
  jobRole: string | null;
  description: string;
  entries: ProfileEntry[];
}): Promise<ActionResponse> {
  return callServerAction("createAccessProfile", [params]);
}

export async function decideReviewItemAction(
  campaignId: string,
  itemId: string,
  decision: ReviewDecision
): Promise<ActionResponse> {
  return callServerAction("decideReviewItem", [campaignId, itemId, decision]);
}

export async function startReviewCampaignAction(
  type: ReviewType
): Promise<ActionResponse> {
  return callServerAction("startReviewCampaign", [type]);
}

export async function changeSystemAdminRoleAction(
  targetUserId: string,
  newRole: SystemRole
): Promise<ActionResponse> {
  return callServerAction("changeSystemAdminRole", [targetUserId, newRole]);
}

export async function toggleSystemAdminStatusAction(
  targetUserId: string
): Promise<ActionResponse> {
  return callServerAction("toggleSystemAdminStatus", [targetUserId]);
}

export async function updateSecuritySettingsAction(params: {
  viewerDocumentPolicy: "NONE" | "METADATA";
  requireSeparationOfDuties: boolean;
  adminAlwaysRequiresApproval: boolean;
  day7ReviewEnabled: boolean;
  sessionTimeoutHours: number;
  notifyByEmail: boolean;
}): Promise<ActionResponse> {
  return callServerAction("updateSecuritySettings", [params]);
}

export async function updateWorkspaceBrandingAction(params: {
  companyName: string;
  workEmailDomain: string;
  logoUrl: string | null;
  brandColor?: string;
}): Promise<ActionResponse> {
  return callServerAction("updateWorkspaceBranding", [params]);
}

export async function markAllNotificationsReadAction(): Promise<ActionResponse> {
  return callServerAction("markAllNotificationsRead", []);
}
