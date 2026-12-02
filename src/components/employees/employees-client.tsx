"use client";

import React, { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowRight,
  CheckCircle2,
  Filter,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Wrench,
  X,
} from "lucide-react";
import { createAndOnboardEmployeeAction } from "@/app/actions";
import {
  ACCESS_LEVEL_INFO,
  formatShortDate,
  fullName,
} from "@/lib/domain/helpers";
import type {
  AccessGrant,
  AccessLevel,
  AccessProfile,
  AppUser,
  Department,
  Employee,
  EmployeeStatus,
  Location,
  Tool,
} from "@/lib/domain/types";
import {
  AccessLevelBadge,
  EmployeeStatusBadge,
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

const LOCATIONS: Location[] = [
  "Berlin HQ",
  "Munich",
  "Remote (Germany)",
  "Remote (EU)",
];

const ROLE_SUGGESTIONS: Record<Department, string[]> = {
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

interface DraftToolSelection {
  toolId: string;
  level: AccessLevel;
  vendorRole: string | null;
  reasonLabel: string;
}

export function EmployeesClient({
  currentUser,
  employees,
  allEmployeesForManagers,
  grants,
  tools,
  profiles,
  canCreate,
  workEmailDomain = "",
  initialAction,
  initialStateFilter,
  initialReplacementEmployeeId,
}: {
  currentUser: AppUser;
  employees: Employee[];
  allEmployeesForManagers: Employee[];
  grants: AccessGrant[];
  tools: Tool[];
  profiles: AccessProfile[];
  canCreate: boolean;
  workEmailDomain?: string;
  initialAction?: string;
  initialStateFilter?: string;
  initialReplacementEmployeeId?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // Directory filters
  const [quickState, setQuickState] = useState<"ALL" | EmployeeStatus>(
    (initialStateFilter as EmployeeStatus) || "ALL"
  );
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState<string>("ALL");
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [managerFilter, setManagerFilter] = useState<string>("ALL");
  const [locationFilter, setLocationFilter] = useState<string>("ALL");
  const [accessStateFilter, setAccessStateFilter] = useState<string>("ALL");
  const [startFrom, setStartFrom] = useState<string>("");
  const [endUntil, setEndUntil] = useState<string>("");

  // 6-step Onboarding Wizard state
  const replacementTarget = useMemo(
    () =>
      initialReplacementEmployeeId
        ? allEmployeesForManagers.find((e) => e.id === initialReplacementEmployeeId) ?? null
        : null,
    [initialReplacementEmployeeId, allEmployeesForManagers]
  );

  const [wizardOpen, setWizardOpen] = useState<boolean>(
    initialAction === "add" || Boolean(replacementTarget)
  );
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
  const [replacingEmp, setReplacingEmp] = useState<Employee | null>(replacementTarget);

  // Step 1 & 2 form values
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [emailTouched, setEmailTouched] = useState(false);
  const [department, setDepartment] = useState<Department>(
    replacementTarget?.department ?? "Sales"
  );
  const [jobRole, setJobRole] = useState<string>(
    replacementTarget?.jobRole ?? "Account Executive"
  );
  const defaultManagerId =
    allEmployeesForManagers.find((e) => e.status === "ACTIVE")?.id ?? "";
  const defaultStartDate = () => new Date().toISOString().slice(0, 10);
  const emailDomain = workEmailDomain.trim() || "company.com";

  const [managerId, setManagerId] = useState<string>(
    replacementTarget?.managerId ?? defaultManagerId
  );
  const [location, setLocation] = useState<Location>(
    (replacementTarget?.location as Location) ?? "Berlin HQ"
  );
  const [startDate, setStartDate] = useState<string>(defaultStartDate);
  const [scheduleForStartDate, setScheduleForStartDate] = useState<boolean>(false);

  // Step 3 & 4 recommended / adjusted tool selections
  const [toolSelections, setToolSelections] = useState<DraftToolSelection[]>(() =>
    computeProfileRecommendations(
      profiles,
      tools,
      replacementTarget?.department ?? "Sales",
      replacementTarget?.jobRole ?? "Account Executive"
    )
  );

  // Compute per-employee access summary
  const employeeAccessSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        total: number;
        ready: number;
        pendingApproval: number;
        manualPending: number;
        failed: number;
        stateTag: "ALL_READY" | "PENDING" | "ISSUES" | "REMOVED";
      }
    >();

    for (const emp of employees) {
      const empGrants = grants.filter(
        (g) => g.employeeId === emp.id && g.status !== "REMOVED" && g.status !== "REJECTED"
      );
      const ready = empGrants.filter(
        (g) => g.status === "ACTIVE" || g.status === "SCHEDULED"
      ).length;
      const pendingApproval = empGrants.filter(
        (g) => g.status === "PENDING_APPROVAL"
      ).length;
      const manualPending = empGrants.filter(
        (g) => g.status === "AWAITING_MANUAL" || g.status === "REMOVAL_PENDING"
      ).length;
      const failed = empGrants.filter(
        (g) => g.status === "FAILED" || g.status === "NOT_CONNECTED"
      ).length;

      let stateTag: "ALL_READY" | "PENDING" | "ISSUES" | "REMOVED" = "ALL_READY";
      if (emp.status === "FORMER" && empGrants.length === 0) {
        stateTag = "REMOVED";
      } else if (failed > 0) {
        stateTag = "ISSUES";
      } else if (pendingApproval > 0 || manualPending > 0) {
        stateTag = "PENDING";
      }

      map.set(emp.id, {
        total: empGrants.length,
        ready,
        pendingApproval,
        manualPending,
        failed,
        stateTag,
      });
    }
    return map;
  }, [employees, grants]);

  const distinctRoles = useMemo(() => {
    const set = new Set<string>();
    for (const e of employees) set.add(e.jobRole);
    return Array.from(set).sort();
  }, [employees]);

  const managersList = useMemo(() => {
    return allEmployeesForManagers.filter((e) => e.status === "ACTIVE");
  }, [allEmployeesForManagers]);

  const filteredEmployees = useMemo(() => {
    return employees.filter((emp) => {
      if (quickState !== "ALL" && emp.status !== quickState) return false;
      if (departmentFilter !== "ALL" && emp.department !== departmentFilter) return false;
      if (roleFilter !== "ALL" && emp.jobRole !== roleFilter) return false;
      if (managerFilter !== "ALL" && emp.managerId !== managerFilter) return false;
      if (locationFilter !== "ALL" && emp.location !== locationFilter) return false;

      const summary = employeeAccessSummary.get(emp.id);
      if (accessStateFilter !== "ALL" && summary?.stateTag !== accessStateFilter) {
        return false;
      }

      if (startFrom && emp.startDate < startFrom) return false;
      if (endUntil && (!emp.endDate || emp.endDate > endUntil)) return false;

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const name = fullName(emp).toLowerCase();
        const match =
          name.includes(q) ||
          emp.email.toLowerCase().includes(q) ||
          emp.department.toLowerCase().includes(q) ||
          emp.jobRole.toLowerCase().includes(q) ||
          emp.location.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [
    employees,
    quickState,
    departmentFilter,
    roleFilter,
    managerFilter,
    locationFilter,
    accessStateFilter,
    startFrom,
    endUntil,
    search,
    employeeAccessSummary,
  ]);

  function openAddWizard(replacement?: Employee | null) {
    const rep = replacement ?? null;
    setReplacingEmp(rep);
    setFirstName("");
    setLastName("");
    setEmail("");
    setEmailTouched(false);
    const dept = rep?.department ?? "Sales";
    const role = rep?.jobRole ?? ROLE_SUGGESTIONS[dept][0];
    setDepartment(dept);
    setJobRole(role);
    setManagerId(rep?.managerId ?? defaultManagerId);
    setLocation((rep?.location as Location) ?? "Berlin HQ");
    setStartDate(defaultStartDate());
    setScheduleForStartDate(false);
    setToolSelections(computeProfileRecommendations(profiles, tools, dept, role));
    setStep(1);
    setWizardOpen(true);
  }

  function handleNameChange(newFirst: string, newLast: string) {
    setFirstName(newFirst);
    setLastName(newLast);
    if (!emailTouched) {
      const slugFirst = newFirst
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]/g, "");
      setEmail(slugFirst ? `${slugFirst}@${emailDomain}` : "");
    }
  }

  function handleDeptOrRoleChange(newDept: Department, newRole: string) {
    setDepartment(newDept);
    setJobRole(newRole);
    setToolSelections(computeProfileRecommendations(profiles, tools, newDept, newRole));
  }

  function updateToolLevel(toolId: string, level: AccessLevel) {
    const tool = tools.find((t) => t.id === toolId);
    setToolSelections((prev) => {
      const existing = prev.find((p) => p.toolId === toolId);
      if (existing) {
        return prev.map((p) =>
          p.toolId === toolId
            ? {
                ...p,
                level,
                vendorRole:
                  level === "NO_ACCESS"
                    ? null
                    : tool?.vendorRoleMap[level] ?? p.vendorRole,
              }
            : p
        );
      }
      return [
        ...prev,
        {
          toolId,
          level,
          vendorRole: level === "NO_ACCESS" ? null : tool?.vendorRoleMap[level] ?? "Member",
          reasonLabel: "Added during onboarding review",
        },
      ];
    });
  }

  const activeSelections = useMemo(
    () => toolSelections.filter((t) => t.level !== "NO_ACCESS"),
    [toolSelections]
  );

  // Classify Step 5 Provisioning Buckets
  const provisioningBuckets = useMemo(() => {
    const automatic: Array<{ sel: DraftToolSelection; tool: Tool }> = [];
    const approvalRequired: Array<{ sel: DraftToolSelection; tool: Tool }> = [];
    const manual: Array<{ sel: DraftToolSelection; tool: Tool }> = [];

    for (const sel of activeSelections) {
      const tool = tools.find((t) => t.id === sel.toolId);
      if (!tool) continue;

      if (
        tool.accessMode === "APPROVAL_REQUIRED" ||
        sel.level === "ADMIN" ||
        sel.level === "ELEVATED"
      ) {
        approvalRequired.push({ sel, tool });
      } else if (
        tool.accessMode === "MANUAL" ||
        tool.provisioning === "MANUAL" ||
        tool.integration.method === "MANUAL" ||
        tool.integration.status !== "CONNECTED"
      ) {
        manual.push({ sel, tool });
      } else {
        automatic.push({ sel, tool });
      }
    }
    return { automatic, approvalRequired, manual };
  }, [activeSelections, tools]);

  function handleStartOnboarding() {
    startTransition(async () => {
      const res = await createAndOnboardEmployeeAction({
        firstName,
        lastName,
        email,
        photoUrl: null,
        department,
        jobRole,
        managerId: managerId || null,
        location,
        startDate,
        scheduleForStartDate,
        replacementOfId: replacingEmp?.id ?? null,
        requestedTools: activeSelections,
      });

      if (res.ok && res.data?.employeeId) {
        toast.success(res.message);
        setWizardOpen(false);
        router.push(`/employees/${res.data.employeeId}`);
      } else {
        toast.error(res.message);
      }
    });
  }

  const stateCounts = useMemo(() => {
    return {
      ALL: employees.length,
      ACTIVE: employees.filter((e) => e.status === "ACTIVE").length,
      UPCOMING: employees.filter((e) => e.status === "UPCOMING").length,
      LEAVING: employees.filter((e) => e.status === "LEAVING").length,
      FORMER: employees.filter((e) => e.status === "FORMER").length,
    };
  }, [employees]);

  return (
    <div className="space-y-5">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Employees
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Standardise software access across Joiners, Movers, and Leavers.
          </p>
        </div>

        {canCreate ? (
          <button
            type="button"
            onClick={() => openAddWizard(null)}
            className="inline-flex items-center gap-2 rounded-xl bg-cyan-700 px-4 py-2.5 text-xs font-semibold text-white shadow-2xs hover:bg-cyan-800 transition"
          >
            <Plus className="h-4 w-4" />
            <span>Add Employee</span>
          </button>
        ) : (
          <div className="text-xs text-slate-500 bg-slate-100 rounded-xl px-3 py-2 border border-slate-200">
            Signed in as {currentUser.role.replace("_", " ")} (Read-only directory view)
          </div>
        )}
      </div>

      {/* QUICK STATE TABS */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: "ALL", label: "All", count: stateCounts.ALL },
              { key: "ACTIVE", label: "Active", count: stateCounts.ACTIVE },
              { key: "UPCOMING", label: "Starting Soon", count: stateCounts.UPCOMING },
              { key: "LEAVING", label: "Leaving", count: stateCounts.LEAVING },
              { key: "FORMER", label: "Former", count: stateCounts.FORMER },
            ] as const
          ).map((tab) => {
            const active = quickState === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setQuickState(tab.key)}
                className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-cyan-700 text-white shadow-2xs"
                    : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                    active ? "bg-cyan-800 text-cyan-50" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search Input */}
        <div className="relative w-full sm:w-72">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employees…"
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cyan-700 focus:outline-none"
          />
        </div>
      </div>

      {/* FILTERS BAR */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mr-1">
            <Filter className="h-3.5 w-3.5" />
            <span>Filters:</span>
          </div>

          <select
            aria-label="Filter by Department"
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-700 focus:border-cyan-700 focus:outline-none"
          >
            <option value="ALL">All Departments</option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-700 focus:border-cyan-700 focus:outline-none"
          >
            <option value="ALL">All Roles</option>
            {distinctRoles.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Manager"
            value={managerFilter}
            onChange={(e) => setManagerFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-700 focus:border-cyan-700 focus:outline-none"
          >
            <option value="ALL">All Managers</option>
            {managersList.map((m) => (
              <option key={m.id} value={m.id}>
                Manager: {fullName(m)}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Location"
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-700 focus:border-cyan-700 focus:outline-none"
          >
            <option value="ALL">All Locations</option>
            {LOCATIONS.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Access Status"
            value={accessStateFilter}
            onChange={(e) => setAccessStateFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-700 focus:border-cyan-700 focus:outline-none"
          >
            <option value="ALL">All Access States</option>
            <option value="ALL_READY">✓ All Accesses Ready</option>
            <option value="PENDING">⏳ Pending Approval / Manual</option>
            <option value="ISSUES">⚠ Provisioning Issues</option>
            <option value="REMOVED">— All Accounts Removed</option>
          </select>

          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <span>Start ≥</span>
            <input
              type="date"
              value={startFrom}
              onChange={(e) => setStartFrom(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50/70 px-2 py-1 text-xs text-slate-700"
            />
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <span>End ≤</span>
            <input
              type="date"
              value={endUntil}
              onChange={(e) => setEndUntil(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50/70 px-2 py-1 text-xs text-slate-700"
            />
          </div>

          {(departmentFilter !== "ALL" ||
            roleFilter !== "ALL" ||
            managerFilter !== "ALL" ||
            locationFilter !== "ALL" ||
            accessStateFilter !== "ALL" ||
            startFrom ||
            endUntil ||
            search) && (
            <button
              type="button"
              onClick={() => {
                setDepartmentFilter("ALL");
                setRoleFilter("ALL");
                setManagerFilter("ALL");
                setLocationFilter("ALL");
                setAccessStateFilter("ALL");
                setStartFrom("");
                setEndUntil("");
                setSearch("");
              }}
              className="text-xs font-medium text-cyan-700 hover:underline ml-auto"
            >
              Reset filters
            </button>
          )}
        </div>
      </div>

      {/* EMPLOYEE DIRECTORY TABLE */}
      <div className="rounded-2xl border border-slate-200/90 bg-white shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Employee</th>
                <th className="py-3 px-4">Department &amp; Role</th>
                <th className="py-3 px-4">Manager &amp; Location</th>
                <th className="py-3 px-4">Status &amp; Dates</th>
                <th className="py-3 px-4">Software Access Readiness</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-sm text-slate-500">
                    No employees match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp) => {
                  const manager = emp.managerId
                    ? allEmployeesForManagers.find((m) => m.id === emp.managerId)
                    : null;
                  const summary = employeeAccessSummary.get(emp.id) ?? {
                    total: 0,
                    ready: 0,
                    pendingApproval: 0,
                    manualPending: 0,
                    failed: 0,
                    stateTag: "ALL_READY" as const,
                  };

                  return (
                    <tr
                      key={emp.id}
                      className="hover:bg-slate-50/80 transition group"
                    >
                      <td className="py-3.5 px-4">
                        <Link
                          href={`/employees/${emp.id}`}
                          className="flex items-center gap-3"
                        >
                          <UserAvatar
                            name={fullName(emp)}
                            photoUrl={emp.photoUrl}
                            size="md"
                          />
                          <div>
                            <div className="font-semibold text-slate-900 group-hover:text-cyan-800 transition">
                              {fullName(emp)}
                            </div>
                            <div className="text-xs text-slate-500">{emp.email}</div>
                          </div>
                        </Link>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-medium text-slate-800">{emp.department}</div>
                        <div className="text-xs text-slate-500">{emp.jobRole}</div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="text-xs font-medium text-slate-700">
                          {manager ? fullName(manager) : "Executive / Direct"}
                        </div>
                        <div className="text-xs text-slate-500">{emp.location}</div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex flex-col items-start gap-1">
                          <EmployeeStatusBadge status={emp.status} />
                          <span className="text-[11px] text-slate-500">
                            {emp.status === "UPCOMING"
                              ? `Starts ${formatShortDate(emp.startDate)}`
                              : emp.status === "LEAVING"
                                ? `Leaves ${formatShortDate(emp.endDate)}`
                                : emp.status === "FORMER"
                                  ? `Left ${formatShortDate(emp.endDate)}`
                                  : `Started ${formatShortDate(emp.startDate)}`}
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        {emp.status === "FORMER" && summary.total === 0 ? (
                          <ToneBadge
                            tone="off"
                            symbol="✓"
                            label="0 active accounts (Archived)"
                          />
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <ToneBadge
                              tone={
                                summary.ready === summary.total && summary.total > 0
                                  ? "ok"
                                  : "info"
                              }
                              symbol={
                                summary.ready === summary.total && summary.total > 0
                                  ? "✓"
                                  : "•"
                              }
                              label={`${summary.ready}/${summary.total} accesses ready`}
                            />
                            {summary.pendingApproval > 0 ? (
                              <ToneBadge
                                tone="warn"
                                symbol="⏳"
                                label={`${summary.pendingApproval} approval pending`}
                              />
                            ) : null}
                            {summary.manualPending > 0 ? (
                              <ToneBadge
                                tone="warn"
                                symbol="⏳"
                                label={`${summary.manualPending} manual task`}
                              />
                            ) : null}
                            {summary.failed > 0 ? (
                              <ToneBadge
                                tone="bad"
                                symbol="✕"
                                label={`${summary.failed} failed`}
                              />
                            ) : null}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          {canCreate &&
                          (emp.status === "LEAVING" || emp.status === "FORMER") ? (
                            <button
                              type="button"
                              onClick={() => openAddWizard(emp)}
                              title="Create a replacement employee with the same standard role profile (without copying personal exceptions)"
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              + Replacement
                            </button>
                          ) : null}
                          <Link
                            href={`/employees/${emp.id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-cyan-300 hover:text-cyan-800 transition"
                          >
                            <span>Profile</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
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

      {/* 6-STEP JOINER / ONBOARDING WIZARD MODAL */}
      {wizardOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add and onboard employee"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4 overflow-y-auto"
        >
          <div className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden my-8">
            {/* Wizard Header */}
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-cyan-700" />
                  <h2 className="text-base font-semibold text-slate-900">
                    {replacingEmp
                      ? `Create Replacement for ${fullName(replacingEmp)}`
                      : "Add Employee & Start Onboarding"}
                  </h2>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Person → Role → Recommended Access → Review → Provision → Complete
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWizardOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Replacement Notice Banner (Section 21) */}
            {replacingEmp ? (
              <div className="px-6 py-3 bg-cyan-50/80 border-b border-cyan-200/80 flex items-center justify-between gap-3 text-xs text-cyan-950">
                <div>
                  <span className="font-semibold">Replacement Safeguard Active:</span>{" "}
                  Pre-filled {replacingEmp.department} · {replacingEmp.jobRole} standard profile from{" "}
                  <span className="font-semibold">{fullName(replacingEmp)}</span>. Personal access exceptions and temporary elevated permissions were{" "}
                  <span className="underline font-semibold">not</span> copied.
                </div>
                <ToneBadge tone="brand" symbol="✓" label="Clean Role Baseline" />
              </div>
            ) : null}

            {/* Step Progress Indicator */}
            <div className="px-6 py-3 border-b border-slate-100 bg-white grid grid-cols-6 gap-2">
              {[
                { num: 1, title: "1. Person" },
                { num: 2, title: "2. Role" },
                { num: 3, title: "3. Recommended" },
                { num: 4, title: "4. Adjust" },
                { num: 5, title: "5. Summary" },
                { num: 6, title: "6. Provision" },
              ].map((s) => {
                const isCurrent = step === s.num;
                const isDone = step > s.num;
                return (
                  <button
                    key={s.num}
                    type="button"
                    onClick={() => {
                      if (firstName.trim() && lastName.trim() && email.trim()) {
                        setStep(s.num as 1 | 2 | 3 | 4 | 5 | 6);
                      }
                    }}
                    className={`rounded-lg px-2 py-1.5 text-left text-[11px] font-semibold transition ${
                      isCurrent
                        ? "bg-cyan-700 text-white"
                        : isDone
                          ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                          : "bg-slate-50 text-slate-500 border border-slate-200/70"
                    }`}
                  >
                    {s.title}
                  </button>
                );
              })}
            </div>

            {/* Step Body */}
            <div className="p-6 max-h-[62vh] overflow-y-auto">
              {/* STEP 1: EMPLOYEE INFORMATION */}
              {step === 1 ? (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Step 1 — Employee Information
                    </h3>
                    <p className="text-xs text-slate-500">
                      Enter the joiner’s identity and company email address.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        First Name *
                      </label>
                      <input
                        type="text"
                        value={firstName}
                        onChange={(e) => handleNameChange(e.target.value, lastName)}
                        placeholder="e.g. Hannah"
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-cyan-700 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Last Name *
                      </label>
                      <input
                        type="text"
                        value={lastName}
                        onChange={(e) => handleNameChange(firstName, e.target.value)}
                        placeholder="e.g. Becker"
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-cyan-700 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Professional Email *
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmailTouched(true);
                        setEmail(e.target.value);
                      }}
                      placeholder="hannah@company.com"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-cyan-700 focus:outline-none"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      Used as the primary identifier for SSO, SCIM, and SaaS invitations.
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex items-center gap-3">
                    <UserAvatar
                      name={`${firstName || "New"} ${lastName || "Employee"}`}
                      size="lg"
                    />
                    <div>
                      <div className="text-xs font-semibold text-slate-800">
                        Automatic Initials Avatar Ready
                      </div>
                      <div className="text-[11px] text-slate-500">
                        You can also upload a custom profile photo at any time on the employee profile page.
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* STEP 2: ROLE & ORGANISATION */}
              {step === 2 ? (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Step 2 — Role &amp; Organisation
                    </h3>
                    <p className="text-xs text-slate-500">
                      Selecting Department and Role automatically determines the recommended Access Profile.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Department *
                      </label>
                      <select
                        value={department}
                        onChange={(e) => {
                          const newDept = e.target.value as Department;
                          const defaultRole = ROLE_SUGGESTIONS[newDept][0];
                          handleDeptOrRoleChange(newDept, defaultRole);
                        }}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-cyan-700 focus:outline-none"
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
                        Job Role *
                      </label>
                      <input
                        type="text"
                        list="role-suggestions"
                        value={jobRole}
                        onChange={(e) => handleDeptOrRoleChange(department, e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-cyan-700 focus:outline-none"
                      />
                      <datalist id="role-suggestions">
                        {ROLE_SUGGESTIONS[department].map((r) => (
                          <option key={r} value={r} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Line Manager
                      </label>
                      <select
                        value={managerId}
                        onChange={(e) => setManagerId(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-cyan-700 focus:outline-none"
                      >
                        <option value="">Executive / No Line Manager</option>
                        {managersList.map((m) => (
                          <option key={m.id} value={m.id}>
                            {fullName(m)} ({m.department} · {m.jobRole})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Location *
                      </label>
                      <select
                        value={location}
                        onChange={(e) => setLocation(e.target.value as Location)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-cyan-700 focus:outline-none"
                      >
                        {LOCATIONS.map((loc) => (
                          <option key={loc} value={loc}>
                            {loc}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Start Date *
                      </label>
                      <input
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-cyan-700 focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center pt-5">
                      <label className="flex items-start gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={scheduleForStartDate}
                          onChange={(e) => setScheduleForStartDate(e.target.checked)}
                          className="mt-0.5 rounded border-slate-300 text-cyan-700 focus:ring-cyan-600"
                        />
                        <span className="text-xs text-slate-700">
                          <span className="font-semibold block text-slate-900">
                            Pre-Onboarding Mode: Schedule for Start Date
                          </span>
                          Queue automatic accounts for {formatShortDate(startDate)} instead of activating immediately.
                        </span>
                      </label>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* STEP 3: RECOMMENDED ACCESS */}
              {step === 3 ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Step 3 — Recommended Access
                      </h3>
                      <p className="text-xs text-slate-500">
                        Combined from <span className="font-medium text-slate-700">All Employees</span> +{" "}
                        <span className="font-medium text-slate-700">
                          {department} · {jobRole}
                        </span>{" "}
                        Access Profiles.
                      </p>
                    </div>
                    <ToneBadge
                      tone="brand"
                      symbol="✦"
                      label={`${activeSelections.length} recommended tools`}
                    />
                  </div>

                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {activeSelections.map((sel) => {
                      const tool = tools.find((t) => t.id === sel.toolId);
                      if (!tool) return null;
                      return (
                        <div
                          key={sel.toolId}
                          className="p-3.5 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3">
                            <ToolMark name={tool.name} category={tool.category} size="sm" />
                            <div>
                              <div className="text-xs font-semibold text-slate-900">
                                {tool.name}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {sel.reasonLabel}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <AccessLevelBadge
                              level={sel.level}
                              vendorRole={sel.vendorRole}
                              showVendorRole
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* STEP 4: REVIEW & ADJUST */}
              {step === 4 ? (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Step 4 — Review &amp; Adjust Access
                    </h3>
                    <p className="text-xs text-slate-500">
                      Adjust permission levels or include additional tools before provisioning starts.
                    </p>
                  </div>

                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {tools.map((tool) => {
                      const sel = toolSelections.find((s) => s.toolId === tool.id);
                      const currentLevel: AccessLevel = sel?.level ?? "NO_ACCESS";
                      return (
                        <div
                          key={tool.id}
                          className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3">
                            <ToolMark name={tool.name} category={tool.category} size="sm" />
                            <div>
                              <div className="text-xs font-semibold text-slate-900">
                                {tool.name}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {tool.category} · Mode: {tool.accessMode.replace("_", " ")}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <select
                              value={currentLevel}
                              onChange={(e) =>
                                updateToolLevel(tool.id, e.target.value as AccessLevel)
                              }
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-cyan-700 focus:outline-none"
                            >
                              {(
                                [
                                  "NO_ACCESS",
                                  "VIEW_ONLY",
                                  "STANDARD",
                                  "ELEVATED",
                                  "ADMIN",
                                ] as AccessLevel[]
                              ).map((lvl) => (
                                <option key={lvl} value={lvl}>
                                  {ACCESS_LEVEL_INFO[lvl].label}
                                  {lvl !== "NO_ACCESS" && tool.vendorRoleMap[lvl]
                                    ? ` (${tool.vendorRoleMap[lvl]})`
                                    : ""}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* STEP 5: PROVISIONING SUMMARY */}
              {step === 5 ? (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Step 5 — Provisioning Summary
                    </h3>
                    <p className="text-xs text-slate-500">
                      Access Hub routes each tool automatically based on its connector capabilities and approval policy.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {/* Automatic */}
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-emerald-950 flex items-center gap-1.5">
                          <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
                          <span>Automatic Provisioning</span>
                        </span>
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                          {provisioningBuckets.automatic.length}
                        </span>
                      </div>
                      <ul className="mt-2.5 space-y-1.5 text-xs text-emerald-900">
                        {provisioningBuckets.automatic.map(({ tool, sel }) => (
                          <li key={tool.id} className="flex items-center justify-between">
                            <span className="font-medium">{tool.name}</span>
                            <span className="text-[11px] text-emerald-700">
                              {sel.vendorRole ?? sel.level}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* Approval Required */}
                    <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-amber-950 flex items-center gap-1.5">
                          <ShieldCheck className="h-3.5 w-3.5 text-amber-700" />
                          <span>Requires Approval</span>
                        </span>
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                          {provisioningBuckets.approvalRequired.length}
                        </span>
                      </div>
                      <ul className="mt-2.5 space-y-1.5 text-xs text-amber-900">
                        {provisioningBuckets.approvalRequired.length === 0 ? (
                          <li className="text-[11px] text-amber-700">None</li>
                        ) : (
                          provisioningBuckets.approvalRequired.map(({ tool, sel }) => (
                            <li key={tool.id} className="flex items-center justify-between">
                              <span className="font-medium">{tool.name}</span>
                              <span className="text-[11px] text-amber-700">
                                {sel.vendorRole ?? sel.level}
                              </span>
                            </li>
                          ))
                        )}
                      </ul>
                    </div>

                    {/* Manual Task */}
                    <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-sky-950 flex items-center gap-1.5">
                          <Wrench className="h-3.5 w-3.5 text-sky-700" />
                          <span>Manual Setup Task</span>
                        </span>
                        <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-bold text-sky-800">
                          {provisioningBuckets.manual.length}
                        </span>
                      </div>
                      <ul className="mt-2.5 space-y-1.5 text-xs text-sky-900">
                        {provisioningBuckets.manual.length === 0 ? (
                          <li className="text-[11px] text-sky-700">None</li>
                        ) : (
                          provisioningBuckets.manual.map(({ tool, sel }) => (
                            <li key={tool.id} className="flex items-center justify-between">
                              <span className="font-medium">{tool.name}</span>
                              <span className="text-[11px] text-sky-700">
                                {sel.vendorRole ?? sel.level}
                              </span>
                            </li>
                          ))
                        )}
                      </ul>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* STEP 6: START ONBOARDING */}
              {step === 6 ? (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
                    <div className="flex items-center gap-3">
                      <UserAvatar
                        name={`${firstName || "New"} ${lastName || "Employee"}`}
                        size="lg"
                      />
                      <div>
                        <h3 className="text-base font-semibold text-slate-900">
                          {firstName} {lastName}
                        </h3>
                        <p className="text-xs text-slate-600">
                          {email} · {department} · {jobRole} · Starts{" "}
                          {formatShortDate(startDate)}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                      <div className="rounded-xl bg-white border border-slate-200 p-3">
                        <div className="text-lg font-bold text-emerald-700">
                          {provisioningBuckets.automatic.length}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {scheduleForStartDate ? "Scheduled Auto" : "Immediate Auto"}
                        </div>
                      </div>
                      <div className="rounded-xl bg-white border border-slate-200 p-3">
                        <div className="text-lg font-bold text-amber-700">
                          {provisioningBuckets.approvalRequired.length}
                        </div>
                        <div className="text-[11px] text-slate-500">Approval Requests</div>
                      </div>
                      <div className="rounded-xl bg-white border border-slate-200 p-3">
                        <div className="text-lg font-bold text-sky-700">
                          {provisioningBuckets.manual.length}
                        </div>
                        <div className="text-[11px] text-slate-500">Manual Tasks</div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Wizard Footer */}
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
              <button
                type="button"
                onClick={() =>
                  step > 1
                    ? setStep((s) => (s - 1) as 1 | 2 | 3 | 4 | 5 | 6)
                    : setWizardOpen(false)
                }
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {step === 1 ? "Cancel" : "← Back"}
              </button>

              {step < 6 ? (
                <button
                  type="button"
                  disabled={
                    step === 1 &&
                    (!firstName.trim() || !lastName.trim() || !email.trim())
                  }
                  onClick={() => setStep((s) => (s + 1) as 1 | 2 | 3 | 4 | 5 | 6)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-40"
                >
                  <span>Continue</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleStartOnboarding}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {isPending ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      <span>Starting Onboarding…</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Start Onboarding</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function computeProfileRecommendations(
  profiles: AccessProfile[],
  tools: Tool[],
  department: Department,
  jobRole: string
): DraftToolSelection[] {
  const baseline = profiles.find((p) => p.department === null);
  const exact = profiles.find(
    (p) =>
      p.department === department &&
      p.jobRole?.toLowerCase() === jobRole.trim().toLowerCase()
  );
  const deptFallback = profiles.find(
    (p) => p.department === department && p.jobRole === null
  );
  const roleProfile = exact ?? deptFallback ?? null;

  const map = new Map<string, DraftToolSelection>();

  if (baseline) {
    for (const entry of baseline.entries) {
      map.set(entry.toolId, {
        toolId: entry.toolId,
        level: entry.level,
        vendorRole: entry.vendorRole,
        reasonLabel: "All Employees Profile",
      });
    }
  }

  if (roleProfile) {
    for (const entry of roleProfile.entries) {
      const existing = map.get(entry.toolId);
      if (
        !existing ||
        ACCESS_LEVEL_INFO[entry.level].rank >=
          ACCESS_LEVEL_INFO[existing.level].rank
      ) {
        map.set(entry.toolId, {
          toolId: entry.toolId,
          level: entry.level,
          vendorRole: entry.vendorRole,
          reasonLabel: `${roleProfile.name} Profile`,
        });
      }
    }
  }

  return Array.from(map.values()).filter((item) =>
    tools.some((t) => t.id === item.toolId && !t.archived)
  );
}
