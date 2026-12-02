"use client";

import React, { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  Calendar,
  Clock,
  FileText,
  Lock,
  MapPin,
  Plus,
  ShieldAlert,
  Trash2,
  Upload,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react";
import {
  applyEmployeeRoleChangeAction,
  completeDay7ReviewAction,
  convertFailedToManualTaskAction,
  deleteEmployeeDocumentAction,
  offboardEmployeeAction,
  requestAccessExceptionAction,
  retryFailedProvisioningAction,
  revokeSingleGrantAction,
  updateEmployeeAvatarAction,
  uploadEmployeeDocumentAction,
} from "@/app/actions";
import {
  ACCESS_LEVEL_INFO,
  formatDateTime,
  formatShortDate,
  fullName,
} from "@/lib/domain/helpers";
import type {
  AccessGrant,
  AccessLevel,
  AccessProfile,
  AuditEvent,
  Department,
  DocumentKind,
  Employee,
  EmployeeDocument,
  Tool,
} from "@/lib/domain/types";
import {
  AccessLevelBadge,
  EmployeeStatusBadge,
  GrantStatusBadge,
  ToneBadge,
  ToolMark,
  UserAvatar,
} from "@/components/ui/badges";

const DEPARTMENTS: Department[] = [
  "Sales",
  "Customer Success",
  "Finance",
  "Engineering",
  "Product & Design",
  "People & Culture",
  "Marketing",
  "Operations",
];

const ROLE_OPTIONS: Record<Department, string[]> = {
  Sales: ["Account Executive", "Senior Account Executive", "Sales Development Representative", "VP Sales"],
  "Customer Success": ["Customer Success Manager", "Onboarding Specialist", "Head of Customer Success"],
  Finance: ["Financial Controller", "Senior Accountant", "Finance Manager"],
  Engineering: ["Backend Engineer", "Frontend Engineer", "Platform / DevOps Lead", "Engineering Manager"],
  Product: ["Product Manager", "Product Designer"],
  "Product & Design": ["Product Manager", "Senior Product Designer", "UX Researcher"],
  "People & Culture": ["People & Culture Lead", "Talent Acquisition Manager", "HR Operations Specialist"],
  Marketing: ["Growth Marketing Manager", "Content & Brand Lead", "Demand Generation Specialist"],
  Operations: ["Head of IT & Security", "Operations Manager", "Legal & Compliance Counsel"],
};

export interface Day7ReviewSnapshot {
  activeToolsCount: number;
  pendingApprovalCount: number;
  pendingManualCount: number;
  failedCount: number;
  missingRecommendedToolIds: string[];
  allReady: boolean;
}

export function EmployeeDetailClient({
  employee,
  manager,
  allEmployees,
  grants,
  tools,
  profiles,
  documents,
  documentAccessMode,
  canManageDocs,
  auditEvents,
  day7Snapshot,
  permissions,
  initialTab,
}: {
  employee: Employee;
  manager: Employee | null;
  allEmployees: Employee[];
  grants: AccessGrant[];
  tools: Tool[];
  profiles: AccessProfile[];
  documents: EmployeeDocument[];
  documentAccessMode: "FULL" | "METADATA" | "NONE";
  canManageDocs: boolean;
  auditEvents: AuditEvent[];
  day7Snapshot: Day7ReviewSnapshot;
  permissions: {
    canEdit: boolean;
    canChangeRole: boolean;
    canOffboard: boolean;
    canRequestException: boolean;
    canCreateReplacement: boolean;
  };
  initialTab?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [activeTab, setActiveTab] = useState<
    "overview" | "access" | "documents" | "activity"
  >(
    initialTab === "access" ||
      initialTab === "documents" ||
      initialTab === "activity"
      ? initialTab
      : "overview"
  );

  // Modals
  const [moverOpen, setMoverOpen] = useState(false);
  const [offboardOpen, setOffboardOpen] = useState(false);
  const [exceptionOpen, setExceptionOpen] = useState(false);

  // Mover (Role / Department Change) state
  const [newDepartment, setNewDepartment] = useState<Department>(
    employee.department === "Sales" ? "Customer Success" : "Sales"
  );
  const [newJobRole, setNewJobRole] = useState<string>(
    employee.department === "Sales"
      ? "Customer Success Manager"
      : "Account Executive"
  );
  const [newManagerId, setNewManagerId] = useState<string>(
    employee.managerId ?? allEmployees.find((e) => e.id !== employee.id && e.status === "ACTIVE")?.id ?? ""
  );
  const [exceptionDecisions, setExceptionDecisions] = useState<
    Record<string, "KEEP" | "REMOVE">
  >(() => {
    const init: Record<string, "KEEP" | "REMOVE"> = {};
    for (const g of grants) {
      if (g.status === "ACTIVE" && g.exception) {
        init[g.id] = "REMOVE";
      }
    }
    return init;
  });

  // Offboarding 4-step wizard state
  const [offboardStep, setOffboardStep] = useState<1 | 2 | 3 | 4>(1);
  const [offboardMode, setOffboardMode] = useState<"IMMEDIATE" | "SCHEDULED">(
    "IMMEDIATE"
  );
  const [offboardDate, setOffboardDate] = useState<string>(
    () => new Date().toISOString().slice(0, 10)
  );
  const [offboardTime, setOffboardTime] = useState<string>("18:00");
  const [ownershipRecipientId, setOwnershipRecipientId] = useState<string>(
    employee.managerId ?? allEmployees.find((e) => e.id !== employee.id && e.status === "ACTIVE")?.id ?? ""
  );
  const [offboardConfirmText, setOffboardConfirmText] = useState<string>("");

  // Request Exception Modal state
  const [excToolId, setExcToolId] = useState<string>(tools[0]?.id ?? "");
  const [excLevel, setExcLevel] = useState<AccessLevel>("VIEW_ONLY");
  const [excKind, setExcKind] = useState<
    "PERMANENT_EXCEPTION" | "TEMPORARY" | "ADMIN_EXCEPTION"
  >("TEMPORARY");
  const [excReason, setExcReason] = useState<string>("");
  const [excExpiresAt, setExcExpiresAt] = useState<string>(
    () => new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10)
  );

  // Revoke confirmation modal
  const [revokeModal, setRevokeModal] = useState<{
    grantId: string;
    toolName: string;
    level: string;
    vendorRole: string | null;
  } | null>(null);

  // Upload Document form state
  const [docKind, setDocKind] = useState<DocumentKind>("NDA");
  const [docFileName, setDocFileName] = useState<string>("");

  const activeGrants = useMemo(
    () => grants.filter((g) => g.status !== "REMOVED"),
    [grants]
  );
  const removedGrants = useMemo(
    () => grants.filter((g) => g.status === "REMOVED"),
    [grants]
  );

  // Compute live Mover Role Change Diff (Section 19)
  const roleChangeDiff = useMemo(() => {
    const baseline = profiles.find((p) => p.department === null);
    const exact = profiles.find(
      (p) =>
        p.department === newDepartment &&
        p.jobRole?.toLowerCase() === newJobRole.trim().toLowerCase()
    );
    const deptFallback = profiles.find(
      (p) => p.department === newDepartment && p.jobRole === null
    );
    const targetProfile = exact ?? deptFallback ?? null;

    const targetMap = new Map<
      string,
      { level: AccessLevel; vendorRole: string | null; sourceLabel: string }
    >();
    if (baseline) {
      for (const e of baseline.entries) {
        targetMap.set(e.toolId, {
          level: e.level,
          vendorRole: e.vendorRole,
          sourceLabel: "All Employees Profile",
        });
      }
    }
    if (targetProfile) {
      for (const e of targetProfile.entries) {
        targetMap.set(e.toolId, {
          level: e.level,
          vendorRole: e.vendorRole,
          sourceLabel: `${targetProfile.name} Profile`,
        });
      }
    }

    const currentActive = grants.filter(
      (g) =>
        g.status === "ACTIVE" ||
        g.status === "SCHEDULED" ||
        g.status === "PENDING_APPROVAL" ||
        g.status === "AWAITING_MANUAL"
    );

    const keep: Array<{ tool: Tool; level: AccessLevel }> = [];
    const add: Array<{ tool: Tool; toLevel: AccessLevel; vendorRole: string | null }> = [];
    const change: Array<{
      tool: Tool;
      fromLevel: AccessLevel;
      toLevel: AccessLevel;
    }> = [];
    const remove: Array<{ tool: Tool; fromLevel: AccessLevel }> = [];
    const exceptions: Array<{ grant: AccessGrant; tool: Tool }> = [];

    for (const g of currentActive) {
      if (g.exception) {
        const t = tools.find((tl) => tl.id === g.toolId);
        if (t) exceptions.push({ grant: g, tool: t });
      }
    }

    for (const [toolId, rec] of targetMap.entries()) {
      const tool = tools.find((t) => t.id === toolId);
      if (!tool) continue;
      const existing = currentActive.find((g) => g.toolId === toolId);
      if (!existing) {
        add.push({ tool, toLevel: rec.level, vendorRole: rec.vendorRole });
      } else if (existing.level === rec.level) {
        keep.push({ tool, level: rec.level });
      } else {
        change.push({ tool, fromLevel: existing.level, toLevel: rec.level });
      }
    }

    for (const g of currentActive) {
      if (g.exception) continue;
      if (!targetMap.has(g.toolId)) {
        const tool = tools.find((t) => t.id === g.toolId);
        if (tool) remove.push({ tool, fromLevel: g.level });
      }
    }

    return { targetProfile, keep, add, change, remove, exceptions };
  }, [profiles, newDepartment, newJobRole, grants, tools]);

  // Compute Offboarding Impact Preview (Section 20)
  const offboardingPreview = useMemo(() => {
    const active = grants.filter(
      (g) => g.status === "ACTIVE" || g.status === "SCHEDULED"
    );
    const pending = grants.filter((g) => g.status === "PENDING_APPROVAL");

    const autoDisable: Array<{ grant: AccessGrant; tool: Tool }> = [];
    const manualRemove: Array<{ grant: AccessGrant; tool: Tool }> = [];
    const ownershipTransfers: Tool[] = [];

    for (const g of active) {
      const tool = tools.find((t) => t.id === g.toolId);
      if (!tool) continue;
      if (
        tool.accessMode === "MANUAL" ||
        tool.provisioning === "MANUAL" ||
        tool.integration.method === "MANUAL" ||
        tool.integration.status !== "CONNECTED"
      ) {
        manualRemove.push({ grant: g, tool });
      } else {
        autoDisable.push({ grant: g, tool });
      }
      if (tool.supportsOwnershipTransfer) {
        ownershipTransfers.push(tool);
      }
    }

    return {
      autoDisable,
      manualRemove,
      pendingCount: pending.length,
      ownershipTransfers,
    };
  }, [grants, tools]);

  function handleRetryGrant(grantId: string) {
    startTransition(async () => {
      const res = await retryFailedProvisioningAction(grantId);
      if (res.ok) {
        toast.success(res.message);
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleConvertGrantToManual(grantId: string) {
    startTransition(async () => {
      const res = await convertFailedToManualTaskAction(grantId);
      if (res.ok) {
        toast.success(res.message);
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleRevokeGrant(grantId: string, toolName: string) {
    startTransition(async () => {
      const res = await revokeSingleGrantAction(
        grantId,
        `Manual revocation of ${toolName} from employee profile`
      );
      if (res.ok) {
        toast.success(res.message);
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleCompleteDay7(provisionMissing: boolean) {
    startTransition(async () => {
      const res = await completeDay7ReviewAction(employee.id, provisionMissing);
      if (res.ok) {
        toast.success(res.message);
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleSubmitRoleChange() {
    startTransition(async () => {
      const decisionsArray = Object.entries(exceptionDecisions).map(
        ([grantId, decision]) => ({
          grantId,
          decision,
        })
      );
      const res = await applyEmployeeRoleChangeAction({
        employeeId: employee.id,
        newDepartment,
        newJobRole,
        newManagerId: newManagerId || null,
        exceptionDecisions: decisionsArray,
      });
      if (res.ok) {
        toast.success(res.message);
        setMoverOpen(false);
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleSubmitOffboarding() {
    startTransition(async () => {
      const effectiveDate =
        offboardMode === "IMMEDIATE" ? "2026-10-08" : offboardDate;
      const res = await offboardEmployeeAction({
        employeeId: employee.id,
        effectiveDate,
        effectiveTime: offboardTime,
        immediate: offboardMode === "IMMEDIATE",
        ownershipRecipientId: ownershipRecipientId || null,
      });
      if (res.ok) {
        toast.success(res.message);
        setOffboardOpen(false);
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleSubmitException(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await requestAccessExceptionAction({
        employeeId: employee.id,
        toolId: excToolId,
        level: excLevel,
        kind: excKind,
        reason: excReason,
        expiresAt: excKind === "TEMPORARY" ? excExpiresAt : null,
      });
      if (res.ok) {
        toast.success(res.message);
        setExceptionOpen(false);
        setExcReason("");
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 400_000) {
      toast.error("Please select an image smaller than 400 KB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : null;
      startTransition(async () => {
        const res = await updateEmployeeAvatarAction(employee.id, dataUrl);
        if (res.ok) {
          toast.success(res.message);
          router.refresh();
        } else {
          toast.error(res.message);
        }
      });
    };
    reader.readAsDataURL(file);
  }

  function handleAddDocument(e: React.FormEvent) {
    e.preventDefault();
    const defaultName =
      docFileName.trim() ||
      `${docKind}_${employee.firstName}_${employee.lastName}.pdf`;
    startTransition(async () => {
      const res = await uploadEmployeeDocumentAction(
        employee.id,
        docKind,
        defaultName,
        286_400
      );
      if (res.ok) {
        toast.success(res.message);
        setDocFileName("");
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleDeleteDocument(docId: string) {
    startTransition(async () => {
      const res = await deleteEmployeeDocumentAction(docId);
      if (res.ok) {
        toast.success(res.message);
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  const empFullName = fullName(employee);
  const readyAccessCount = activeGrants.filter(
    (g) => g.status === "ACTIVE" || g.status === "SCHEDULED"
  ).length;

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <div>
        <Link
          href="/employees"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Employees</span>
        </Link>
      </div>

      {/* PROFILE HEADER */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="relative group">
              <UserAvatar
                name={empFullName}
                photoUrl={employee.photoUrl}
                size="xl"
              />
              {permissions.canEdit ? (
                <label
                  title="Upload or replace employee photo"
                  className="absolute -bottom-1 -right-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-xs hover:bg-slate-50"
                >
                  <Upload className="h-3 w-3" />
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
              ) : null}
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-semibold text-slate-900">
                  {empFullName}
                </h1>
                <EmployeeStatusBadge status={employee.status} />
                {employee.status === "FORMER" ? (
                  <ToneBadge
                    tone="off"
                    symbol="🔒"
                    label="Archived Record · 0 Active Accounts"
                  />
                ) : (
                  <ToneBadge
                    tone={
                      readyAccessCount === activeGrants.length &&
                      activeGrants.length > 0
                        ? "ok"
                        : "info"
                    }
                    symbol="✓"
                    label={`${readyAccessCount}/${activeGrants.length} accesses ready`}
                  />
                )}
              </div>

              <div className="mt-1 text-sm text-slate-600">{employee.email}</div>

              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600">
                <span>
                  <strong className="font-semibold text-slate-800">Department:</strong>{" "}
                  {employee.department}
                </span>
                <span>
                  <strong className="font-semibold text-slate-800">Role:</strong>{" "}
                  {employee.jobRole}
                </span>
                <span>
                  <strong className="font-semibold text-slate-800">Manager:</strong>{" "}
                  {manager ? (
                    <Link
                      href={`/employees/${manager.id}`}
                      className="text-cyan-800 hover:underline font-medium"
                    >
                      {fullName(manager)}
                    </Link>
                  ) : (
                    "Executive"
                  )}
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-slate-400" />
                  {employee.location}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  Start: {formatShortDate(employee.startDate)}
                </span>
                {employee.endDate ? (
                  <span className="inline-flex items-center gap-1 text-amber-800 font-medium">
                    <Clock className="h-3.5 w-3.5" />
                    End: {formatShortDate(employee.endDate)}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {/* LIFECYCLE ACTION BUTTONS */}
          <div className="flex flex-wrap items-center gap-2">
            {permissions.canRequestException && employee.status !== "FORMER" ? (
              <button
                type="button"
                onClick={() => setExceptionOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                <Plus className="h-3.5 w-3.5 text-cyan-700" />
                <span>Request Access</span>
              </button>
            ) : null}

            {permissions.canChangeRole && employee.status !== "FORMER" ? (
              <button
                type="button"
                onClick={() => setMoverOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                <ArrowRightLeft className="h-3.5 w-3.5 text-sky-700" />
                <span>Change Role / Dept</span>
              </button>
            ) : null}

            {permissions.canCreateReplacement ? (
              <Link
                href={`/employees?replace=${employee.id}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                <UserPlus className="h-3.5 w-3.5 text-emerald-700" />
                <span>Create Replacement</span>
              </Link>
            ) : null}

            {permissions.canOffboard && employee.status !== "FORMER" ? (
              <button
                type="button"
                onClick={() => {
                  setOffboardStep(1);
                  setOffboardConfirmText("");
                  setOffboardOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 transition"
              >
                <UserMinus className="h-3.5 w-3.5" />
                <span>Offboard Employee</span>
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* TABS BAR */}
      <div className="border-b border-slate-200 flex items-center gap-2">
        {(
          [
            { id: "overview", label: "Overview" },
            {
              id: "access",
              label: `Access (${activeGrants.length})`,
            },
            {
              id: "documents",
              label: `Documents (${documentAccessMode === "NONE" ? "Restricted" : documents.length})`,
            },
            {
              id: "activity",
              label: `Activity (${auditEvents.length})`,
            },
          ] as const
        ).map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition ${
                active
                  ? "border-cyan-700 text-cyan-900"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-5">
            {/* Day 7 Post-Onboarding Check Card (Section 18) */}
            {employee.status !== "FORMER" ? (
              <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-50 text-cyan-800 border border-cyan-200">
                      <UserCheck className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900">
                        Day 7 Post-Onboarding Access Check
                      </h2>
                      <p className="text-xs text-slate-500">
                        Verifies that all required tools are active and no recommended profile access was missed.
                      </p>
                    </div>
                  </div>
                  {employee.day7ReviewedAt ? (
                    <ToneBadge
                      tone="ok"
                      symbol="✓"
                      label={`Verified ${formatShortDate(employee.day7ReviewedAt)}`}
                    />
                  ) : (
                    <ToneBadge
                      tone="warn"
                      symbol="⏳"
                      label="Review Recommended"
                    />
                  )}
                </div>

                <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                    <div className="text-lg font-semibold text-emerald-700">
                      {day7Snapshot.activeToolsCount}
                    </div>
                    <div className="text-[11px] text-slate-500">Active Tools</div>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                    <div className="text-lg font-semibold text-amber-700">
                      {day7Snapshot.pendingApprovalCount}
                    </div>
                    <div className="text-[11px] text-slate-500">Pending Approvals</div>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                    <div className="text-lg font-semibold text-sky-700">
                      {day7Snapshot.pendingManualCount}
                    </div>
                    <div className="text-[11px] text-slate-500">Pending Manual</div>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                    <div className="text-lg font-semibold text-red-700">
                      {day7Snapshot.missingRecommendedToolIds.length}
                    </div>
                    <div className="text-[11px] text-slate-500">Missing Profile Tools</div>
                  </div>
                </div>

                {permissions.canEdit && !employee.day7ReviewedAt ? (
                  <div className="mt-4 flex flex-wrap items-center justify-end gap-2.5">
                    {day7Snapshot.missingRecommendedToolIds.length > 0 ? (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleCompleteDay7(true)}
                        className="rounded-xl bg-cyan-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cyan-800"
                      >
                        Provision Missing Tools &amp; Complete Day 7 Check
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleCompleteDay7(false)}
                      className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Mark Day 7 Review Complete
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Access Snapshot */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-slate-900">
                  Assigned Software Access ({activeGrants.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab("access")}
                  className="text-xs font-semibold text-cyan-700 hover:underline"
                >
                  Manage full access table →
                </button>
              </div>

              {activeGrants.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                  {employee.status === "FORMER"
                    ? `All ${removedGrants.length} software accounts were revoked during offboarding. Historical records remain preserved below.`
                    : "No active software access grants assigned."}
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {activeGrants.map((grant) => {
                    const tool = tools.find((t) => t.id === grant.toolId);
                    if (!tool) return null;
                    return (
                      <div
                        key={grant.id}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-3">
                          <ToolMark name={tool.name} category={tool.category} size="sm" />
                          <div>
                            <Link
                              href={`/tools/${tool.id}`}
                              className="text-xs font-semibold text-slate-900 hover:text-cyan-800"
                            >
                              {tool.name}
                            </Link>
                            <div className="text-[11px] text-slate-500">
                              {grant.reasonLabel}
                              {grant.exception?.expiresAt
                                ? ` · Expires ${formatShortDate(grant.exception.expiresAt)}`
                                : ""}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <AccessLevelBadge
                            level={grant.level}
                            vendorRole={grant.vendorRole}
                            showVendorRole
                          />
                          <GrantStatusBadge status={grant.status} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: ROLE & DEPARTMENT TIMELINE */}
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
              <h2 className="text-sm font-semibold text-slate-900">
                Role &amp; Lifecycle History
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Immutable employment and access profile transitions
              </p>

              <div className="mt-4 space-y-3">
                {employee.history.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900">
                        {item.kind.replace("_", " ")}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {formatShortDate(item.at)}
                      </span>
                    </div>
                    <div className="mt-1 font-medium text-slate-700">
                      {item.department} · {item.jobRole}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">{item.note}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* TAB 2: ACCESS */}
      {activeTab === "access" ? (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200/90 bg-white shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Active &amp; Pending Software Access ({activeGrants.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Shows why each tool is assigned, vendor role mapping, and failure recovery controls.
                </p>
              </div>
              {permissions.canRequestException && employee.status !== "FORMER" ? (
                <button
                  type="button"
                  onClick={() => setExceptionOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cyan-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Request Exception / Temporary Access</span>
                </button>
              ) : null}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">SaaS Tool</th>
                    <th className="py-3 px-4">Access Level &amp; Vendor Role</th>
                    <th className="py-3 px-4">Source / Reason</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {activeGrants.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-xs text-slate-500">
                        No active or pending software access records.
                      </td>
                    </tr>
                  ) : (
                    activeGrants.map((grant) => {
                      const tool = tools.find((t) => t.id === grant.toolId);
                      if (!tool) return null;
                      return (
                        <tr key={grant.id} className="hover:bg-slate-50/70">
                          <td className="py-3.5 px-4">
                            <Link
                              href={`/tools/${tool.id}`}
                              className="flex items-center gap-3"
                            >
                              <ToolMark
                                name={tool.name}
                                category={tool.category}
                                size="sm"
                              />
                              <div>
                                <div className="font-semibold text-slate-900 hover:text-cyan-800">
                                  {tool.name}
                                </div>
                                <div className="text-xs text-slate-500">
                                  {tool.category}
                                </div>
                              </div>
                            </Link>
                          </td>

                          <td className="py-3.5 px-4">
                            <AccessLevelBadge
                              level={grant.level}
                              vendorRole={grant.vendorRole}
                              showVendorRole
                            />
                          </td>

                          <td className="py-3.5 px-4">
                            <div className="text-xs font-medium text-slate-800">
                              {grant.reasonLabel}
                            </div>
                            {grant.exception ? (
                              <div className="mt-0.5 text-[11px] text-amber-800">
                                Exception ({grant.exception.kind.replace("_", " ")})
                                {grant.exception.expiresAt
                                  ? ` · Expires ${formatShortDate(grant.exception.expiresAt)}`
                                  : ""}
                              </div>
                            ) : null}
                          </td>

                          <td className="py-3.5 px-4">
                            <GrantStatusBadge status={grant.status} />
                          </td>

                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-2">
                              {grant.status === "FAILED" && permissions.canEdit ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() => handleRetryGrant(grant.id)}
                                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-cyan-800 hover:bg-cyan-50"
                                  >
                                    Retry
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() => handleConvertGrantToManual(grant.id)}
                                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                  >
                                    Convert to Manual Task
                                  </button>
                                </>
                              ) : null}

                              {permissions.canEdit &&
                              grant.status !== "REMOVAL_PENDING" ? (
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() =>
                                    setRevokeModal({
                                      grantId: grant.id,
                                      toolName: tool.name,
                                      level: grant.level,
                                      vendorRole: grant.vendorRole,
                                    })
                                  }
                                  className="rounded-lg border border-red-200 bg-red-50/60 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100"
                                >
                                  Revoke
                                </button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Removed / Historical Grants */}
          {removedGrants.length > 0 ? (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                Historical / Removed Accounts ({removedGrants.length})
              </h3>
              <div className="divide-y divide-slate-100">
                {removedGrants.map((grant) => {
                  const tool = tools.find((t) => t.id === grant.toolId);
                  return (
                    <div
                      key={grant.id}
                      className="py-2.5 flex items-center justify-between text-xs text-slate-600"
                    >
                      <div>
                        <span className="font-semibold text-slate-800">
                          {tool?.name ?? grant.toolId}
                        </span>{" "}
                        · {grant.vendorRole ?? grant.level} · {grant.reasonLabel}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-slate-400">
                          Removed {formatShortDate(grant.removedAt)}
                        </span>
                        <GrantStatusBadge status="REMOVED" />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* TAB 3: DOCUMENTS (Section 14) */}
      {activeTab === "documents" ? (
        <div className="space-y-4">
          {documentAccessMode === "NONE" ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-6 flex items-start gap-3">
              <Lock className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-amber-950">
                  Confidential Employee Documents Restricted
                </h3>
                <p className="mt-1 text-xs text-amber-900 leading-relaxed">
                  Employment contracts, NDAs, and offboarding checklists are restricted by RBAC to{" "}
                  <strong>P&amp;C / HR Admin</strong> and <strong>Global Admin</strong> roles. Switch to Alex Bergmann (P&amp;C Admin) or Megan Frydel (Global Admin) in the top bar to manage employee documents.
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
                <h2 className="text-sm font-semibold text-slate-900 mb-3">
                  Employee HR &amp; Access Documents ({documents.length})
                </h2>
                <div className="divide-y divide-slate-100">
                  {documents.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">
                      No documents uploaded for this employee yet.
                    </p>
                  ) : (
                    documents.map((doc) => (
                      <div
                        key={doc.id}
                        className="py-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                            <FileText className="h-4 w-4" />
                          </div>
                          <div>
                            <div className="text-xs font-semibold text-slate-900">
                              {doc.fileName}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {doc.kind.replace("_", " ")} ·{" "}
                              {Math.round(doc.sizeBytes / 1024)} KB · Uploaded{" "}
                              {formatShortDate(doc.uploadedAt)}
                            </div>
                          </div>
                        </div>
                        {canManageDocs ? (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleDeleteDocument(doc.id)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        ) : null}
                      </div>
                    ))
                  )}
                </div>
              </div>

              {canManageDocs ? (
                <form
                  onSubmit={handleAddDocument}
                  className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-3 h-fit"
                >
                  <h3 className="text-sm font-semibold text-slate-900">
                    Upload Employee Document
                  </h3>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Document Type
                    </label>
                    <select
                      value={docKind}
                      onChange={(e) => setDocKind(e.target.value as DocumentKind)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                    >
                      <option value="CONTRACT">Employment Contract</option>
                      <option value="NDA">Non-Disclosure Agreement (NDA)</option>
                      <option value="OFFBOARDING_CHECKLIST">Offboarding Checklist</option>
                      <option value="OTHER">Other HR Document</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      File Name (PDF / DOCX)
                    </label>
                    <input
                      type="text"
                      value={docFileName}
                      onChange={(e) => setDocFileName(e.target.value)}
                      placeholder={`${docKind}_${employee.firstName}_${employee.lastName}.pdf`}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-cyan-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cyan-800"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload Document Record</span>
                  </button>
                </form>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      {/* TAB 4: ACTIVITY LOG */}
      {activeTab === "activity" ? (
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            Employee Audit History ({auditEvents.length})
          </h2>
          <div className="divide-y divide-slate-100">
            {auditEvents.map((ev) => (
              <div key={ev.id} className="py-3 flex items-start justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    {ev.action}{" "}
                    {ev.toolName ? (
                      <span className="text-cyan-800">· {ev.toolName}</span>
                    ) : null}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Actor: {ev.actorName} ({ev.actorRole.replace("_", " ")})
                    {ev.reason ? ` · Reason: ${ev.reason}` : ""}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-[11px] text-slate-400 block">
                    {formatDateTime(ev.at)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* MOVER MODAL — ROLE / DEPARTMENT CHANGE (Section 19) */}
      {moverOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4 overflow-y-auto"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden my-8">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Change Role or Department — {empFullName}
                </h2>
                <p className="text-xs text-slate-500">
                  Calculates the exact difference between current access and the new role’s Access Profile.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMoverOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/60"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[70vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    New Department
                  </label>
                  <select
                    value={newDepartment}
                    onChange={(e) => {
                      const d = e.target.value as Department;
                      setNewDepartment(d);
                      setNewJobRole(ROLE_OPTIONS[d][0]);
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    New Job Role
                  </label>
                  <input
                    type="text"
                    list="mover-roles"
                    value={newJobRole}
                    onChange={(e) => setNewJobRole(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                  />
                  <datalist id="mover-roles">
                    {ROLE_OPTIONS[newDepartment].map((r) => (
                      <option key={r} value={r} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    New Line Manager
                  </label>
                  <select
                    value={newManagerId}
                    onChange={(e) => setNewManagerId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    {allEmployees
                      .filter((e) => e.status === "ACTIVE" && e.id !== employee.id)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {fullName(m)}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {/* Access Diff Preview */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                  <div className="text-xs font-semibold text-emerald-900">
                    + Add / Upgrade ({roleChangeDiff.add.length + roleChangeDiff.change.length})
                  </div>
                  <ul className="mt-2 space-y-1 text-xs text-emerald-800">
                    {roleChangeDiff.add.map(({ tool, toLevel }) => (
                      <li key={tool.id}>
                        + {tool.name} ({toLevel})
                      </li>
                    ))}
                    {roleChangeDiff.change.map(({ tool, fromLevel, toLevel }) => (
                      <li key={tool.id}>
                        ↻ {tool.name}: {fromLevel} → {toLevel}
                      </li>
                    ))}
                    {roleChangeDiff.add.length === 0 &&
                    roleChangeDiff.change.length === 0 ? (
                      <li className="text-slate-400">None</li>
                    ) : null}
                  </ul>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-xs font-semibold text-slate-800">
                    ✓ Keep Unchanged ({roleChangeDiff.keep.length})
                  </div>
                  <ul className="mt-2 space-y-1 text-xs text-slate-600">
                    {roleChangeDiff.keep.map(({ tool }) => (
                      <li key={tool.id}>• {tool.name}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-red-200 bg-red-50/50 p-3">
                  <div className="text-xs font-semibold text-red-900">
                    − Remove Old Access ({roleChangeDiff.remove.length})
                  </div>
                  <ul className="mt-2 space-y-1 text-xs text-red-800">
                    {roleChangeDiff.remove.map(({ tool, fromLevel }) => (
                      <li key={tool.id}>
                        − {tool.name} ({fromLevel})
                      </li>
                    ))}
                    {roleChangeDiff.remove.length === 0 ? (
                      <li className="text-slate-400">None</li>
                    ) : null}
                  </ul>
                </div>
              </div>

              {/* Mandatory Historical Exception Review */}
              {roleChangeDiff.exceptions.length > 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-950">
                    <AlertTriangle className="h-4 w-4 text-amber-700" />
                    <span>
                      Review Historical Exceptions ({roleChangeDiff.exceptions.length})
                    </span>
                  </div>
                  <p className="text-xs text-amber-900">
                    This employee has personal or temporary exceptions granted in their previous role. Decide whether to keep or revoke each exception:
                  </p>
                  <div className="space-y-2">
                    {roleChangeDiff.exceptions.map(({ grant, tool }) => {
                      const decision = exceptionDecisions[grant.id] ?? "REMOVE";
                      return (
                        <div
                          key={grant.id}
                          className="flex items-center justify-between gap-3 rounded-lg bg-white border border-amber-200 p-2.5 text-xs"
                        >
                          <div>
                            <div className="font-semibold text-slate-900">
                              {tool.name} ({grant.vendorRole ?? grant.level})
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {grant.exception?.reason}
                            </div>
                          </div>
                          <select
                            value={decision}
                            onChange={(e) =>
                              setExceptionDecisions((prev) => ({
                                ...prev,
                                [grant.id]: e.target.value as "KEEP" | "REMOVE",
                              }))
                            }
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800"
                          >
                            <option value="REMOVE">Revoke Exception (Recommended)</option>
                            <option value="KEEP">Keep Exception in New Role</option>
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setMoverOpen(false)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleSubmitRoleChange}
                className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-800"
              >
                {isPending ? "Applying Role Change…" : "Apply Role & Access Changes"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* LEAVER MODAL — 4-STEP OFFBOARDING WIZARD (Section 20) */}
      {offboardOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4 overflow-y-auto"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden my-8">
            <div className="px-6 py-4 border-b border-red-100 bg-red-50/60 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="h-5 w-5 text-red-600" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Offboard Employee — {empFullName}
                  </h2>
                  <p className="text-xs text-slate-600">
                    Step {offboardStep} of 4 · Complete Account Deprovisioning &amp; Archive Preservation
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOffboardOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/60"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[65vh] overflow-y-auto">
              {offboardStep === 1 ? (
                <div className="space-y-4">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Step 1 — Timing &amp; Asset Ownership Transfer
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setOffboardMode("IMMEDIATE")}
                      className={`rounded-xl border p-3.5 text-left ${
                        offboardMode === "IMMEDIATE"
                          ? "border-red-600 bg-red-50/40"
                          : "border-slate-200 bg-white"
                      }`}
                    >
                      <div className="text-xs font-semibold text-slate-900">
                        Disable Immediately
                      </div>
                      <p className="mt-1 text-[11px] text-slate-600">
                        Revoke all automated accounts right now and create high-priority manual removal tasks.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setOffboardMode("SCHEDULED")}
                      className={`rounded-xl border p-3.5 text-left ${
                        offboardMode === "SCHEDULED"
                          ? "border-amber-600 bg-amber-50/40"
                          : "border-slate-200 bg-white"
                      }`}
                    >
                      <div className="text-xs font-semibold text-slate-900">
                        Schedule for Last Working Day
                      </div>
                      <p className="mt-1 text-[11px] text-slate-600">
                        Set employee status to Leaving and schedule revocation for the selected date and time.
                      </p>
                    </button>
                  </div>

                  {offboardMode === "SCHEDULED" ? (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700">
                          Effective Date
                        </label>
                        <input
                          type="date"
                          value={offboardDate}
                          onChange={(e) => setOffboardDate(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700">
                          Effective Time (CET)
                        </label>
                        <input
                          type="time"
                          value={offboardTime}
                          onChange={(e) => setOffboardTime(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>
                    </div>
                  ) : null}

                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Data &amp; Document Ownership Recipient (Drive, Notion, HubSpot, GitHub)
                    </label>
                    <select
                      value={ownershipRecipientId}
                      onChange={(e) => setOwnershipRecipientId(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                    >
                      {allEmployees
                        .filter((e) => e.status === "ACTIVE" && e.id !== employee.id)
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {fullName(m)} ({m.department} · {m.jobRole})
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              ) : null}

              {offboardStep === 2 ? (
                <div className="space-y-4">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Step 2 — Exact Offboarding Impact Preview
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5">
                      <div className="text-xs font-semibold text-emerald-950">
                        Automatic Connector Revocation ({offboardingPreview.autoDisable.length})
                      </div>
                      <ul className="mt-2 space-y-1 text-xs text-emerald-900">
                        {offboardingPreview.autoDisable.map(({ tool, grant }) => (
                          <li key={grant.id}>
                            • {tool.name} ({grant.vendorRole ?? grant.level})
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5">
                      <div className="text-xs font-semibold text-amber-950">
                        Manual Removal Tasks Created ({offboardingPreview.manualRemove.length})
                      </div>
                      <ul className="mt-2 space-y-1 text-xs text-amber-900">
                        {offboardingPreview.manualRemove.length === 0 ? (
                          <li>None</li>
                        ) : (
                          offboardingPreview.manualRemove.map(({ tool, grant }) => (
                            <li key={grant.id}>
                              • {tool.name} ({grant.vendorRole ?? grant.level})
                            </li>
                          ))
                        )}
                      </ul>
                    </div>
                  </div>
                </div>
              ) : null}

              {offboardStep === 3 ? (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Step 3 — Former Employee Archive Guarantee
                  </h3>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 space-y-2">
                    <p>
                      ✓ <strong>Zero Active Accounts:</strong> All software access will be revoked or tracked via mandatory manual removal tasks.
                    </p>
                    <p>
                      ✓ <strong>Preserved Historical Audit Trail:</strong> {empFullName} will move to the{" "}
                      <strong>Former Employees</strong> archive so auditors can always verify who had access and when it was removed.
                    </p>
                  </div>
                </div>
              ) : null}

              {offboardStep === 4 ? (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-red-900">
                    Step 4 — Strong Confirmation
                  </h3>
                  <p className="text-xs text-slate-600">
                    Type <span className="font-mono font-bold text-slate-900">{empFullName}</span> below to confirm offboarding:
                  </p>
                  <input
                    type="text"
                    value={offboardConfirmText}
                    onChange={(e) => setOffboardConfirmText(e.target.value)}
                    placeholder={empFullName}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              ) : null}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
              <button
                type="button"
                onClick={() =>
                  offboardStep > 1
                    ? setOffboardStep((s) => (s - 1) as 1 | 2 | 3 | 4)
                    : setOffboardOpen(false)
                }
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
              >
                {offboardStep === 1 ? "Cancel" : "← Back"}
              </button>

              {offboardStep < 4 ? (
                <button
                  type="button"
                  onClick={() => setOffboardStep((s) => (s + 1) as 1 | 2 | 3 | 4)}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
                >
                  Continue →
                </button>
              ) : (
                <button
                  type="button"
                  disabled={
                    isPending ||
                    offboardConfirmText.trim().toLowerCase() !==
                      empFullName.toLowerCase()
                  }
                  onClick={handleSubmitOffboarding}
                  className="rounded-xl bg-red-600 px-5 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-40"
                >
                  {isPending ? "Executing Offboarding…" : "Confirm & Execute Offboarding"}
                </button>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* REQUEST ACCESS EXCEPTION MODAL (Section 22) */}
      {exceptionOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4"
        >
          <form
            onSubmit={handleSubmitException}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Request Additional or Temporary Access
                </h2>
                <p className="text-xs text-slate-500">
                  For {empFullName} · Tracked as an explicit exception with audit trail
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExceptionOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/60"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  SaaS Tool *
                </label>
                <select
                  value={excToolId}
                  onChange={(e) => setExcToolId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                >
                  {tools.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.category} · {t.accessMode.replace("_", " ")})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Access Level *
                  </label>
                  <select
                    value={excLevel}
                    onChange={(e) => setExcLevel(e.target.value as AccessLevel)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    {(
                      ["VIEW_ONLY", "STANDARD", "ELEVATED", "ADMIN"] as AccessLevel[]
                    ).map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {ACCESS_LEVEL_INFO[lvl].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Exception Type *
                  </label>
                  <select
                    value={excKind}
                    onChange={(e) =>
                      setExcKind(
                        e.target.value as
                          | "PERMANENT_EXCEPTION"
                          | "TEMPORARY"
                          | "ADMIN_EXCEPTION"
                      )
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    <option value="TEMPORARY">Temporary Access (Time-bounded)</option>
                    <option value="PERMANENT_EXCEPTION">Role Exception</option>
                    <option value="ADMIN_EXCEPTION">Elevated / Admin Exception</option>
                  </select>
                </div>
              </div>

              {excKind === "TEMPORARY" ? (
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Expiration Date *
                  </label>
                  <input
                    type="date"
                    value={excExpiresAt}
                    onChange={(e) => setExcExpiresAt(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              ) : null}

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Business Justification / Reason *
                </label>
                <textarea
                  rows={3}
                  required
                  value={excReason}
                  onChange={(e) => setExcReason(e.target.value)}
                  placeholder="Explain why this access is needed outside the standard role profile…"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setExceptionOpen(false)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isPending || excReason.trim().length < 4}
                className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-40"
              >
                {isPending ? "Submitting…" : "Submit Access Request"}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* REVOKE CONFIRMATION MODAL */}
      {revokeModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4 border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-red-600 text-white">
                  <AlertTriangle className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Confirm Revoking Access
                  </h3>
                  <p className="text-xs text-slate-500">
                    Explicit confirmation required before revoking software
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRevokeModal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            <div className="rounded-xl border border-red-200 bg-red-50/50 p-4 space-y-2 text-xs text-slate-800">
              <div className="flex justify-between">
                <span className="text-slate-600">Employee:</span>
                <span className="font-semibold text-slate-900">{fullName(employee)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Software Tool:</span>
                <span className="font-semibold text-slate-900">{revokeModal.toolName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Current Level:</span>
                <span className="font-semibold text-slate-900">
                  {revokeModal.level} ({revokeModal.vendorRole ?? "Standard"})
                </span>
              </div>
              <p className="pt-2 border-t border-red-200/80 text-[11px] text-red-900 leading-relaxed font-medium">
                ⚠️ Revoking this access will execute automatic deprovisioning via connector (if connected) or immediately queue a manual removal task for the Tool Admin.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setRevokeModal(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  const target = revokeModal;
                  setRevokeModal(null);
                  handleRevokeGrant(target.grantId, target.toolName);
                }}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                {isPending ? "Revoking Access…" : "Confirm & Revoke Access"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
