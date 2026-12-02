import type { CapabilityKey, CapabilityState, CatalogueCategory, ConnectionMethod } from "@/lib/catalogue/types";

/* ------------------------------------------------------------------ */
/* People & organisation                                               */
/* ------------------------------------------------------------------ */

export const DEPARTMENTS = [
  "Sales",
  "Customer Success",
  "Engineering",
  "Product",
  "Product & Design",
  "Marketing",
  "Finance",
  "People & Culture",
  "Operations",
] as const;
export type Department = (typeof DEPARTMENTS)[number];

export const JOB_ROLES: Record<Department, string[]> = {
  Sales: ["Account Executive", "Senior Account Executive", "Sales Development Representative", "Head of Sales"],
  "Customer Success": ["Customer Success Manager", "Support Specialist", "Head of Customer Success"],
  Engineering: ["Software Engineer", "Senior Backend Engineer", "DevOps Engineer", "Engineering Manager"],
  Product: ["Product Manager", "Product Designer"],
  "Product & Design": ["Product Manager", "Senior Product Designer", "Product Designer"],
  Marketing: ["Content Marketing Manager", "Performance Marketing Manager", "Head of Marketing"],
  Finance: ["Financial Analyst", "Financial Controller", "Accountant", "Head of Finance"],
  "People & Culture": ["People Partner", "Head of People"],
  Operations: ["Operations Manager", "IT Administrator", "Head of IT & Security", "Compliance Lead"],
};

export const LOCATIONS = ["Berlin", "Berlin HQ", "Munich", "Hamburg", "Remote (Germany)", "Remote (EU)"] as const;
export type Location = (typeof LOCATIONS)[number];

/** Application (system) roles — RBAC. */
export type SystemRole = "GLOBAL_ADMIN" | "HR_ADMIN" | "TOOL_ADMIN" | "MANAGER" | "VIEWER";

export interface AppUser {
  id: string;
  name: string;
  email: string;
  title: string;
  avatarUrl: string | null;
  role: SystemRole;
  status: "ACTIVE" | "DISABLED";
  isPrimaryGlobalAdmin: boolean;
  lastLoginAt: string | null;
  addedById: string | null;
  addedAt: string;
  /** Link to the employee record of this administrator, if any. */
  employeeId: string | null;
}

export type EmployeeStatus = "DRAFT" | "UPCOMING" | "ACTIVE" | "LEAVING" | "FORMER";

export interface EmploymentRecord {
  id: string;
  at: string;
  kind: "HIRED" | "ROLE_CHANGE" | "OFFBOARDED";
  department: Department;
  jobRole: string;
  managerId: string | null;
  changedById: string | null;
  note: string | null;
}

export interface OffboardingInfo {
  effectiveAt: string;
  initiatedById: string;
  initiatedAt: string;
  ownershipRecipientId: string | null;
  requestId: string;
  completedAt: string | null;
}

export interface Employee {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  photoUrl: string | null;
  department: Department;
  jobRole: string;
  managerId: string | null;
  location: string;
  startDate: string;
  endDate: string | null;
  status: EmployeeStatus;
  profileId: string | null;
  history: EmploymentRecord[];
  createdAt: string;
  createdById: string | null;
  replacementOfId: string | null;
  onboardingStartedAt: string | null;
  day7ReviewedAt: string | null;
  offboarding: OffboardingInfo | null;
}

/* ------------------------------------------------------------------ */
/* Access model                                                        */
/* ------------------------------------------------------------------ */

export const ACCESS_LEVELS = ["NO_ACCESS", "VIEW_ONLY", "STANDARD", "ELEVATED", "ADMIN"] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];

export interface ProfileEntry {
  toolId: string;
  level: AccessLevel;
  vendorRole: string | null;
}

/**
 * Reusable access template. department === null => company-wide default.
 * jobRole === null => applies to the whole department.
 */
export interface AccessProfile {
  id: string;
  name: string;
  department: Department | null;
  jobRole: string | null;
  description: string;
  entries: ProfileEntry[];
  version: number;
  createdAt: string;
  updatedAt: string;
  updatedById: string | null;
  lastReviewedAt: string | null;
}

export type GrantStatus =
  | "ACTIVE"
  | "SCHEDULED"
  | "PENDING_APPROVAL"
  | "PROVISIONING"
  | "AWAITING_MANUAL"
  | "FAILED"
  | "NOT_CONNECTED"
  | "REJECTED"
  | "REMOVAL_SCHEDULED"
  | "REMOVAL_PENDING"
  | "REMOVED";

export type GrantSource = "COMPANY_DEFAULT" | "PROFILE" | "MANAGER_REQUEST" | "TEMPORARY" | "ADMIN_EXCEPTION";

export type ExceptionKind = "TEMPORARY" | "MANAGER_APPROVED" | "ADMIN_EXCEPTION";

export interface AccessException {
  kind: ExceptionKind;
  reason: string;
  requestedById: string;
  approvedById: string | null;
  expiresAt: string | null;
}

export interface AccessGrant {
  id: string;
  employeeId: string;
  toolId: string;
  level: AccessLevel;
  vendorRole: string | null;
  status: GrantStatus;
  source: GrantSource;
  /** Human-readable reason, e.g. "Sales — Account Executive profile". */
  reasonLabel: string;
  profileId: string | null;
  exception: AccessException | null;
  /**
   * When an exception elevates access the employee already has through a profile,
   * baseLevel is the profile level to fall back to when the exception ends.
   */
  baseLevel: AccessLevel | null;
  requestId: string;
  createdAt: string;
  updatedAt: string;
  activatedAt: string | null;
  removedAt: string | null;
  scheduledFor: string | null;
  /** From the provider when available; null = usage data unavailable. */
  lastUsedAt: string | null;
  /** Requested change waiting for approval (upgrades during a role change). */
  pendingLevel: AccessLevel | null;
}

/* ------------------------------------------------------------------ */
/* Tools (organisation-configured SaaS)                                */
/* ------------------------------------------------------------------ */

export type AccessMode = "AUTOMATIC" | "APPROVAL_REQUIRED" | "MANUAL" | "HYBRID" | "NOT_CONNECTED";
export type ProvisioningPreference = "CONNECTOR" | "MANUAL";
export type ApprovalPolicy =
  | "ANY_ONE"
  | "SPECIFIC"
  | "SPECIFIC_ADMIN"
  | "TWO_APPROVALS"
  | "TWO_APPROVERS"
  | "MANAGER_AND_TOOL_ADMIN"
  | "MANAGER_AND_ADMIN"
  | "GLOBAL_ADMIN_ONLY";
export type ConnectionStatus =
  | "CONNECTED"
  | "NEEDS_ATTENTION"
  | "AUTH_EXPIRED"
  | "CONNECTION_ERROR"
  | "MANUAL_ONLY"
  | "NOT_CONFIGURED";
/** Demo connector behaviour. */
export type MockScenario = "HEALTHY" | "PROVISIONING_FAILURE" | "AUTH_EXPIRED" | "UNREACHABLE";

export interface Integration {
  method: ConnectionMethod;
  status: ConnectionStatus;
  mode: "DEMO" | "LIVE";
  scenario: MockScenario;
  connectedById: string | null;
  connectedAt: string | null;
  lastCheckAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  /** Masked hint only, e.g. "••••••••A92F". The secret itself never leaves the server secret store. */
  credentialHint: string | null;
  credentialRotatedAt: string | null;
  apiUrl: string | null;
  scopes: string[];
}

export interface Tool {
  id: string;
  catalogueId: string | null;
  isCustom: boolean;
  name: string;
  vendor: string;
  category: CatalogueCategory;
  description: string;
  website: string | null;
  documentationUrl: string | null;
  accessMode: AccessMode;
  provisioning: ProvisioningPreference;
  approvalPolicy: ApprovalPolicy;
  specificApproverId: string | null;
  allowManagerApproval: boolean;
  primaryAdminId: string | null;
  backupAdminIds: string[];
  approverIds: string[];
  /** Generic level -> vendor-specific role name. */
  vendorRoleMap: Partial<Record<AccessLevel, string>>;
  /**
   * Organisation-level capability confirmations, e.g. a PLAN_DEPENDENT capability the
   * admin confirmed is included in the company plan, or capabilities declared for a custom tool.
   */
  capabilityOverrides: Partial<Record<CapabilityKey, CapabilityState>>;
  capabilityConfirmedById: string | null;
  integration: Integration;
  supportsOwnershipTransfer: boolean;
  /** Seats purchased per the contract (entered by admin). null = unknown. */
  purchasedSeats: number | null;
  manualInstructions: string;
  lastReviewedAt: string | null;
  nextReviewAt: string | null;
  createdAt: string;
  createdById: string | null;
  archived: boolean;
}

/* ------------------------------------------------------------------ */
/* Automation, approvals, tasks                                        */
/* ------------------------------------------------------------------ */

export type JobOperation =
  | "CREATE_USER"
  | "INVITE_USER"
  | "UPDATE_ROLE"
  | "DISABLE_USER"
  | "REMOVE_USER";

export type JobStatus =
  | "QUEUED"
  | "SCHEDULED"
  | "RUNNING"
  | "SUCCEEDED"
  | "FAILED"
  | "NEEDS_MANUAL_ACTION"
  | "CANCELLED";

export interface AutomationJob {
  id: string;
  requestId: string;
  grantId: string;
  employeeId: string;
  toolId: string;
  operation: JobOperation;
  level: AccessLevel;
  vendorRole: string | null;
  status: JobStatus;
  attempts: number;
  scheduledFor: string | null;
  createdAt: string;
  createdById: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  error: { code: string; message: string; at: string } | null;
  result: string | null;
  taskId: string | null;
}

export type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
export type ApprovalCapacity = "TOOL_APPROVER" | "MANAGER" | "GLOBAL_ADMIN";

export interface ApprovalDecision {
  userId: string;
  decision: "APPROVE" | "REJECT";
  capacity: ApprovalCapacity;
  at: string;
  comment: string | null;
}

export interface Approval {
  id: string;
  requestId: string;
  grantId: string;
  employeeId: string;
  toolId: string;
  level: AccessLevel;
  vendorRole: string | null;
  changeType: "GRANT" | "UPGRADE";
  reason: string;
  requestedById: string;
  requestedAt: string;
  policy: ApprovalPolicy;
  status: ApprovalStatus;
  decisions: ApprovalDecision[];
  decidedAt: string | null;
}

export type TaskType =
  | "MANUAL_PROVISION"
  | "MANUAL_DEPROVISION"
  | "MANUAL_ROLE_CHANGE"
  | "FAILED_AUTOMATION"
  | "OWNERSHIP_TRANSFER"
  | "ACCESS_REVIEW"
  | "INTEGRATION_SETUP";

export type TaskStatus = "TODO" | "IN_PROGRESS" | "BLOCKED" | "COMPLETED" | "CANCELLED";

export interface TaskHistoryEntry {
  at: string;
  byId: string | null;
  status: TaskStatus;
  note: string | null;
}

export interface Task {
  id: string;
  type: TaskType;
  title: string;
  description: string;
  employeeId: string | null;
  toolId: string | null;
  grantId: string | null;
  jobId: string | null;
  requestId: string | null;
  /** What completing the task means for the grant. */
  intent: "PROVISION" | "DEPROVISION" | "ROLE_CHANGE" | "OTHER";
  targetLevel: AccessLevel | null;
  assigneeId: string | null;
  status: TaskStatus;
  dueAt: string | null;
  createdAt: string;
  createdById: string | null;
  completedAt: string | null;
  completedById: string | null;
  history: TaskHistoryEntry[];
}

/* ------------------------------------------------------------------ */
/* Audit, notifications, documents, reviews, settings                  */
/* ------------------------------------------------------------------ */

export type AuditResult = "SUCCESS" | "FAILURE" | "PENDING" | "DENIED" | "INFO";
export type AuditTargetType =
  | "EMPLOYEE"
  | "TOOL"
  | "PROFILE"
  | "USER"
  | "APPROVAL"
  | "TASK"
  | "INTEGRATION"
  | "REVIEW"
  | "SYSTEM";

export interface AuditDetails {
  previousValue?: string;
  newValue?: string;
  approvedBy?: string;
  requestId?: string;
  executionResult?: string;
  [key: string]: string | undefined;
}

export interface AuditEvent {
  id: string;
  at: string;
  actorId: string | null;
  actorName: string;
  actorRole: SystemRole | "SYSTEM";
  action: string;
  targetType: AuditTargetType;
  targetId: string | null;
  targetLabel: string;
  toolId: string | null;
  toolName: string | null;
  result: AuditResult;
  reason: string | null;
  details: AuditDetails;
}

export type NotificationKind =
  | "APPROVAL"
  | "JOINER"
  | "LEAVER"
  | "INTEGRATION"
  | "EXPIRY"
  | "REVIEW"
  | "TASK"
  | "SECURITY";

export interface AppNotification {
  id: string;
  at: string;
  recipientId: string;
  kind: NotificationKind;
  title: string;
  body: string;
  href: string | null;
  readAt: string | null;
  emailed: boolean;
}

export interface EmailOutboxItem {
  id: string;
  at: string;
  to: string;
  subject: string;
  body: string;
  notificationId: string;
}

export type DocumentKind = "CONTRACT" | "NDA" | "OFFBOARDING_CHECKLIST" | "OTHER";

export interface EmployeeDocument {
  id: string;
  employeeId: string;
  kind: DocumentKind;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  uploadedById: string | null;
  /** Demo: only metadata is stored; content is a generated sample. */
  sample: boolean;
}

export type ReviewType =
  | "QUARTERLY_ACCESS"
  | "TOOL_OWNERSHIP"
  | "INACTIVE_LICENCE"
  | "FORMER_EMPLOYEE_ACCOUNTS"
  | "ACCESS_EXCEPTIONS"
  | "RECONCILIATION"
  | "INTEGRATION_HEALTH"
  | "ACCESS_PROFILES";

export type ReviewDecision = "KEEP" | "REVOKE" | "RESOLVED";

export interface ReviewItem {
  id: string;
  grantId: string | null;
  employeeId: string | null;
  toolId: string | null;
  profileId: string | null;
  label: string;
  detail: string;
  decision: ReviewDecision | null;
  decidedById: string | null;
  decidedAt: string | null;
}

export interface ReviewCampaign {
  id: string;
  type: ReviewType;
  title: string;
  createdAt: string;
  createdById: string | null;
  dueAt: string;
  status: "OPEN" | "COMPLETED";
  completedAt: string | null;
  items: ReviewItem[];
}

export interface Settings {
  companyName: string;
  workEmailDomain: string;
  logoUrl?: string | null;
  brandColor?: string;
  viewerDocumentPolicy: "NONE" | "METADATA";
  requireSeparationOfDuties: boolean;
  adminAlwaysRequiresApproval: boolean;
  day7ReviewEnabled: boolean;
  sessionTimeoutHours: number;
  notifyByEmail: boolean;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  workEmailDomain: string;
  logoUrl: string | null;
  brandColor: string;
  createdAt: string;
}

export interface InvitationSummary {
  id: string;
  email: string;
  name: string;
  title: string;
  role: SystemRole;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
}

export interface Database {
  schemaVersion: number;
  seededAt: string;
  requestSeq: number;
  users: AppUser[];
  employees: Employee[];
  profiles: AccessProfile[];
  tools: Tool[];
  grants: AccessGrant[];
  jobs: AutomationJob[];
  approvals: Approval[];
  tasks: Task[];
  audit: AuditEvent[];
  notifications: AppNotification[];
  outbox: EmailOutboxItem[];
  documents: EmployeeDocument[];
  reviews: ReviewCampaign[];
  settings: Settings;
}
