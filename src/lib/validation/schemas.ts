import { z } from "zod";
import { CATALOGUE_CATEGORIES, type ConnectionMethod } from "@/lib/catalogue";
import { ACCESS_LEVELS, DEPARTMENTS, type SystemRole } from "@/lib/domain/types";

export const WorkEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Please enter a valid professional work email address.");

export const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format.");

export const CreateEmployeeSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required.").max(60),
  lastName: z.string().trim().min(1, "Last name is required.").max(60),
  email: WorkEmailSchema,
  photoUrl: z
    .string()
    .max(600_000, "Avatar image must be smaller than 512 KB.")
    .nullable()
    .optional(),
  department: z.enum(DEPARTMENTS),
  jobRole: z.string().trim().min(2, "Role is required.").max(80),
  managerId: z.string().nullable(),
  location: z.string().trim().min(2, "Location is required.").max(60),
  startDate: IsoDateSchema,
  replacementOfId: z.string().nullable().optional(),
  scheduleForStartDate: z.boolean().optional(),
  requestedTools: z.array(
    z.object({
      toolId: z.string().min(1),
      level: z.enum(ACCESS_LEVELS),
      vendorRole: z.string().nullable().optional(),
      reasonLabel: z.string().optional(),
    })
  ),
});

export const RoleChangeSchema = z.object({
  employeeId: z.string().min(1),
  newDepartment: z.enum(DEPARTMENTS),
  newJobRole: z.string().trim().min(2),
  newManagerId: z.string().nullable(),
  exceptionDecisions: z.record(z.string(), z.enum(["KEEP", "REVOKE"])),
});

export const OffboardEmployeeSchema = z.object({
  employeeId: z.string().min(1),
  effectiveDate: IsoDateSchema,
  effectiveTime: z.string().regex(/^\d{2}:\d{2}$/, "Time must be HH:MM"),
  ownershipRecipientId: z.string().nullable(),
});

export const RequestExceptionAccessSchema = z.object({
  employeeId: z.string().min(1),
  toolId: z.string().min(1),
  level: z.enum(ACCESS_LEVELS),
  kind: z.enum(["TEMPORARY", "MANAGER_APPROVED", "ADMIN_EXCEPTION"]),
  reason: z.string().trim().min(4, "Please provide a clear business reason (min 4 characters).").max(240),
  expiresAt: z.string().nullable(),
});

export const AddCatalogueToolSchema = z.object({
  catalogueId: z.string().min(1),
  accessMode: z.enum(["AUTOMATIC", "APPROVAL_REQUIRED", "MANUAL", "HYBRID", "NOT_CONNECTED"]),
  provisioning: z.enum(["CONNECTOR", "MANUAL"]),
  connectionMethod: z.custom<ConnectionMethod>(),
  primaryAdminId: z.string().min(1, "Primary Admin is required."),
  backupAdminIds: z.array(z.string()),
  approverIds: z.array(z.string()),
  approvalPolicy: z.enum([
    "ANY_ONE",
    "SPECIFIC",
    "SPECIFIC_ADMIN",
    "TWO_APPROVALS",
    "TWO_APPROVERS",
    "MANAGER_AND_TOOL_ADMIN",
    "MANAGER_AND_ADMIN",
    "GLOBAL_ADMIN_ONLY",
  ]),
  apiUrl: z.string().trim().nullable().optional(),
  secretToken: z.string().trim().nullable().optional(),
  purchasedSeats: z.number().int().min(1).max(10000).nullable().optional(),
  manualInstructions: z.string().trim().max(1000).optional(),
});

export const AddCustomToolSchema = z.object({
  name: z.string().trim().min(2, "Product name is required.").max(80),
  vendor: z.string().trim().min(2, "Vendor name is required.").max(80),
  website: z.string().trim().url("Please enter a valid website URL.").or(z.literal("")).nullable(),
  category: z.enum(CATALOGUE_CATEGORIES),
  description: z.string().trim().min(6, "Description is required.").max(300),
  primaryAdminId: z.string().min(1, "Primary Admin is required."),
  backupAdminIds: z.array(z.string()),
  approverIds: z.array(z.string()),
  connectionMethod: z.custom<ConnectionMethod>(),
  accessMode: z.enum(["AUTOMATIC", "APPROVAL_REQUIRED", "MANUAL", "HYBRID", "NOT_CONNECTED"]),
  documentationUrl: z.string().trim().url("Please enter a valid documentation URL.").or(z.literal("")).nullable(),
  manualInstructions: z.string().trim().min(4, "Manual setup instructions are required.").max(1000),
  capabilities: z.record(
    z.string(),
    z.enum(["SUPPORTED", "PLAN_DEPENDENT", "LIMITED", "UNSUPPORTED", "UNKNOWN"])
  ),
});

export const AddAdminUserSchema = z.object({
  name: z.string().trim().min(2, "Full name is required.").max(80),
  email: WorkEmailSchema,
  title: z.string().trim().min(2, "Job title is required.").max(80),
  role: z.custom<SystemRole>(),
});

export const SignupSchema = z.object({
  companyName: z.string().trim().min(2, "Company name must be at least 2 characters.").max(100),
  workEmailDomain: z.string().trim().max(100).optional().default(""),
  name: z.string().trim().min(2, "Your full name is required.").max(80),
  title: z.string().trim().max(80).optional().default("Global Administrator"),
  email: WorkEmailSchema,
  password: z.string().min(8, "Password must be at least 8 characters.").max(128),
});

export const LoginSchema = z.object({
  email: WorkEmailSchema,
  password: z.string().min(1, "Password is required.").max(128),
});

export const CreateInvitationSchema = z.object({
  email: WorkEmailSchema,
  name: z.string().trim().min(2, "Colleague name is required.").max(80),
  title: z.string().trim().min(2, "Job title is required.").max(80),
  role: z.enum(["GLOBAL_ADMIN", "HR_ADMIN", "TOOL_ADMIN", "MANAGER", "VIEWER"]),
});

export const AcceptInvitationSchema = z.object({
  token: z.string().min(10, "Invalid invitation token."),
  name: z.string().trim().min(2, "Full name is required.").max(80),
  password: z.string().min(8, "Password must be at least 8 characters.").max(128),
});

export const UpdateWorkspaceBrandingSchema = z.object({
  companyName: z.string().trim().min(2, "Company name is required.").max(100),
  workEmailDomain: z.string().trim().max(100).optional().default(""),
  logoUrl: z
    .string()
    .trim()
    .max(500_000, "Logo image or URL is too large.")
    .nullable()
    .optional(),
  brandColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Brand color must be a valid hex color.")
    .optional(),
});
