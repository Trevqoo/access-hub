"use client";

import React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Layers,
  Plus,
  Rocket,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";
import { useAccessHub } from "@/lib/db/use-access-hub";
import {
  buildGreeting,
  formatShortDate,
  fullName,
} from "@/lib/domain/helpers";
import {
  canAddNewTool,
  canCreateEmployee,
  getVisibleEmployees,
} from "@/lib/rbac/permissions";
import {
  ConnectionStatusBadge,
  EmployeeStatusBadge,
  GrantStatusBadge,
  ToneBadge,
  ToolMark,
  UserAvatar,
} from "@/components/ui/badges";

export default function OverviewPage() {
  const { db, currentUser, workspace } = useAccessHub();

  const visibleEmployees = getVisibleEmployees(currentUser, db.employees);
  const activeEmployees = visibleEmployees.filter((e) => e.status === "ACTIVE");
  const upcomingJoiners = visibleEmployees.filter((e) => e.status === "UPCOMING");
  const leavingEmployees = visibleEmployees.filter((e) => e.status === "LEAVING");

  const pendingApprovals = db.approvals.filter((a) => a.status === "PENDING");
  const activeTools = db.tools.filter((t) => !t.archived);

  const unhealthyTools = activeTools.filter(
    (t) =>
      t.integration.status === "AUTH_EXPIRED" ||
      t.integration.status === "CONNECTION_ERROR" ||
      t.integration.status === "NEEDS_ATTENTION"
  );

  const failedGrants = db.grants.filter((g) => g.status === "FAILED");
  const openTasks = db.tasks.filter(
    (t) => t.status === "TODO" || t.status === "IN_PROGRESS" || t.status === "BLOCKED"
  );

  const accessIssuesCount =
    unhealthyTools.length +
    failedGrants.length +
    db.grants.filter((g) => g.status === "REMOVAL_PENDING").length;

  const currentHour = new Date().getHours();
  const greeting = buildGreeting(currentUser.name, currentHour);

  const day7PendingEmployees = visibleEmployees.filter(
    (e) => e.status === "ACTIVE" && !e.day7ReviewedAt && db.settings.day7ReviewEnabled
  );

  const expiringTempGrants = db.grants
    .filter((g) => g.status === "ACTIVE" && g.exception?.expiresAt)
    .map((g) => {
      const emp = db.employees.find((e) => e.id === g.employeeId);
      const tool = db.tools.find((t) => t.id === g.toolId);
      return { grant: g, emp, tool };
    })
    .filter((x) => x.emp && x.tool);

  const openReviews = db.reviews.filter((r) => r.status === "OPEN");

  const scimToolsCount = activeTools.filter(
    (t) => t.provisioning === "CONNECTOR" && t.integration.method === "SCIM"
  ).length;
  const ssoToolsCount = activeTools.filter(
    (t) => t.integration.method === "OAUTH2" || t.integration.method === "SCIM"
  ).length;
  const manualToolsCount = activeTools.filter(
    (t) => t.provisioning === "MANUAL"
  ).length;
  const scimPercentage =
    activeTools.length > 0
      ? Math.round((scimToolsCount / activeTools.length) * 100)
      : 0;
  const ssoPercentage =
    activeTools.length > 0
      ? Math.round((ssoToolsCount / activeTools.length) * 100)
      : 0;
  const ssoOnlyPercentage = Math.max(0, ssoPercentage - scimPercentage);

  const totalGrants = db.grants.length;
  const activeGrants = db.grants.filter((g) => g.status === "ACTIVE").length;
  const exceptionGrants = db.grants.filter(
    (g) => g.status === "ACTIVE" && Boolean(g.exception)
  ).length;
  const activeGrantsPercentage =
    totalGrants > 0 ? Math.round((activeGrants / totalGrants) * 100) : 100;

  const isBrandNewWorkspace =
    activeTools.length === 0 || visibleEmployees.length === 0;
  const hasConfiguredProfile = db.profiles.some((p) => p.entries.length > 0);
  const attentionTotal =
    pendingApprovals.length +
    upcomingJoiners.length +
    leavingEmployees.length +
    unhealthyTools.length +
    failedGrants.length;

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {greeting}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {workspace.name} · Software access lifecycle &amp; governance overview.
          </p>
        </div>

        {/* QUICK ACTIONS */}
        <div className="flex flex-wrap items-center gap-2.5">
          {canCreateEmployee(currentUser) ? (
            <Link
              href="/employees?action=add"
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-cyan-800 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Employee</span>
            </Link>
          ) : null}

          {canAddNewTool(currentUser) ? (
            <Link
              href="/tools?action=add"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <Plus className="h-3.5 w-3.5 text-slate-500" />
              <span>Add Tool</span>
            </Link>
          ) : null}

          <Link
            href="/approvals"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-amber-600" />
            <span>Review Approvals</span>
            {pendingApprovals.length > 0 ? (
              <span className="rounded-full bg-amber-100 px-1.5 py-0.2 text-[11px] font-bold text-amber-800">
                {pendingApprovals.length}
              </span>
            ) : null}
          </Link>
        </div>
      </div>

      {/* NEW WORKSPACE ONBOARDING CHECKLIST */}
      {isBrandNewWorkspace ? (
        <section className="rounded-2xl border border-cyan-200 bg-gradient-to-r from-cyan-50/90 via-white to-teal-50/60 p-6 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-700 text-white shrink-0">
                <Rocket className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Welcome to {workspace.name}’s Access Hub
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Your workspace starts completely clean. Complete these steps to automate onboarding, approvals, and offboarding for your team.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Link
              href="/tools?action=add"
              className={`rounded-xl border p-4 transition flex flex-col justify-between gap-3 ${
                activeTools.length > 0
                  ? "border-emerald-200 bg-emerald-50/50"
                  : "border-slate-200 bg-white hover:border-cyan-300"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <Boxes className="h-4 w-4 text-cyan-700" />
                  1. Connect SaaS Tools
                </span>
                {activeTools.length > 0 ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : null}
              </div>
              <p className="text-xs text-slate-600">
                Pick from 95+ SaaS apps (Google Workspace, Slack, GitHub, Figma, Stripe…) or add custom internal tools.
              </p>
              <span className="text-xs font-semibold text-cyan-700">
                {activeTools.length > 0 ? `${activeTools.length} tool(s) configured →` : "Add your first tool →"}
              </span>
            </Link>

            <Link
              href="/access-profiles"
              className={`rounded-xl border p-4 transition flex flex-col justify-between gap-3 ${
                hasConfiguredProfile
                  ? "border-emerald-200 bg-emerald-50/50"
                  : "border-slate-200 bg-white hover:border-cyan-300"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <Layers className="h-4 w-4 text-cyan-700" />
                  2. Build Role Access Profiles
                </span>
                {hasConfiguredProfile ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : null}
              </div>
              <p className="text-xs text-slate-600">
                Define default tools per department and role so joiners receive exact least-privilege permissions automatically.
              </p>
              <span className="text-xs font-semibold text-cyan-700">
                Configure Access Profiles →
              </span>
            </Link>

            <Link
              href="/employees?action=add"
              className={`rounded-xl border p-4 transition flex flex-col justify-between gap-3 ${
                visibleEmployees.length > 0
                  ? "border-emerald-200 bg-emerald-50/50"
                  : "border-slate-200 bg-white hover:border-cyan-300"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <UserPlus className="h-4 w-4 text-cyan-700" />
                  3. Onboard Your First Employee
                </span>
                {visibleEmployees.length > 0 ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : null}
              </div>
              <p className="text-xs text-slate-600">
                Run the 6-step Joiner wizard, route sensitive approvals, or invite IT &amp; HR colleagues in Settings.
              </p>
              <span className="text-xs font-semibold text-cyan-700">
                {visibleEmployees.length > 0 ? `${visibleEmployees.length} employee(s) active →` : "Add first employee →"}
              </span>
            </Link>
          </div>
        </section>
      ) : null}

      {/* 4 KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          href="/employees?state=ACTIVE"
          className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs hover:border-cyan-300 transition"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Active Employees</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/70">
              <Users className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="text-2xl font-semibold text-slate-900">
              {activeEmployees.length}
            </span>
            <ToneBadge tone="ok" symbol="✓" label="Standardised" />
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Across {db.profiles.length} role-based Access Profile{db.profiles.length === 1 ? "" : "s"}
          </p>
        </Link>

        <Link
          href="/employees?state=UPCOMING"
          className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs hover:border-cyan-300 transition"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Upcoming Joiners</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-700 border border-sky-200/70">
              <UserPlus className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="text-2xl font-semibold text-slate-900">
              {upcomingJoiners.length}
            </span>
            <ToneBadge tone="info" symbol="🗓" label="Pre-onboarding" />
          </div>
          <p className="mt-2 text-xs text-slate-500 truncate">
            {upcomingJoiners[0]
              ? `Next: ${fullName(upcomingJoiners[0])} (${formatShortDate(upcomingJoiners[0].startDate)})`
              : "No upcoming joiners scheduled"}
          </p>
        </Link>

        <Link
          href="/approvals"
          className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs hover:border-cyan-300 transition"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Pending Approvals</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-700 border border-amber-200/70">
              <ShieldCheck className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="text-2xl font-semibold text-slate-900">
              {pendingApprovals.length}
            </span>
            <ToneBadge
              tone={pendingApprovals.length > 0 ? "warn" : "ok"}
              symbol={pendingApprovals.length > 0 ? "⏳" : "✓"}
              label={pendingApprovals.length > 0 ? "Pending Approval" : "All Clear"}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {openTasks.length} manual provisioning task{openTasks.length === 1 ? "" : "s"} in queue
          </p>
        </Link>

        <Link
          href="/tools"
          className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs hover:border-cyan-300 transition"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Access Issues</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-red-50 text-red-700 border border-red-200/70">
              <ShieldAlert className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="text-2xl font-semibold text-slate-900">
              {accessIssuesCount}
            </span>
            <ToneBadge
              tone={accessIssuesCount > 0 ? "bad" : "ok"}
              symbol={accessIssuesCount > 0 ? "⚠" : "✓"}
              label={accessIssuesCount > 0 ? "Needs Attention" : "Healthy"}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {unhealthyTools.length} integration alert{unhealthyTools.length === 1 ? "" : "s"} ·{" "}
            {failedGrants.length} failed job{failedGrants.length === 1 ? "" : "s"}
          </p>
        </Link>
      </div>

      {/* COMPLIANCE & PROVISIONING VISUALIZER GRID */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">Automation Coverage</span>
            <span className="text-xs font-mono font-bold text-cyan-700">
              {scimPercentage}% SCIM Automated
            </span>
          </div>
          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px] text-slate-500">
              <span>SCIM ({scimToolsCount})</span>
              <span>SSO ({ssoToolsCount})</span>
              <span>Manual ({manualToolsCount})</span>
            </div>
            <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden flex">
              <div
                style={{ width: `${scimPercentage}%` }}
                className="bg-cyan-600 h-full transition-all"
              />
              <div
                style={{ width: `${ssoOnlyPercentage}%` }}
                className="bg-emerald-500 h-full transition-all"
              />
              {activeTools.length > 0 ? (
                <div className="bg-slate-300 flex-1 h-full" />
              ) : null}
            </div>
          </div>
          <p className="text-[11px] text-slate-500 pt-1">
            {activeTools.length === 0
              ? "Add your SaaS tools to track SCIM and SSO automation coverage."
              : `${scimToolsCount} of ${activeTools.length} tools support SCIM automated provisioning.`}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">Access Health &amp; Security</span>
            <span className="text-xs font-mono font-bold text-emerald-700">
              {totalGrants === 0 ? "Ready" : `${activeGrantsPercentage}% Compliant`}
            </span>
          </div>
          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px] text-slate-500">
              <span>Active ({activeGrants})</span>
              <span>Exceptions ({exceptionGrants})</span>
              <span>Pending ({pendingApprovals.length})</span>
            </div>
            <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden flex">
              {totalGrants > 0 ? (
                <>
                  <div
                    style={{ width: `${activeGrantsPercentage}%` }}
                    className="bg-emerald-600 h-full"
                  />
                  <div
                    style={{
                      width: `${Math.round((exceptionGrants / totalGrants) * 100)}%`,
                    }}
                    className="bg-amber-400 h-full"
                  />
                  <div className="bg-slate-300 flex-1 h-full" />
                </>
              ) : null}
            </div>
          </div>
          <p className="text-[11px] text-slate-500 pt-1">
            {exceptionGrants} temporary policy override(s) active with expiry tracking.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">Department Footprint</span>
            <span className="text-xs font-mono font-bold text-slate-600">
              {activeEmployees.length} Active
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="bg-slate-50 p-2 rounded-xl border border-slate-100 flex justify-between">
              <span className="text-slate-600">Engineering:</span>
              <span className="font-semibold text-slate-900">
                {visibleEmployees.filter((e) => e.department === "Engineering").length}
              </span>
            </div>
            <div className="bg-slate-50 p-2 rounded-xl border border-slate-100 flex justify-between">
              <span className="text-slate-600">Product:</span>
              <span className="font-semibold text-slate-900">
                {
                  visibleEmployees.filter(
                    (e) => e.department === "Product" || e.department === "Product & Design"
                  ).length
                }
              </span>
            </div>
            <div className="bg-slate-50 p-2 rounded-xl border border-slate-100 flex justify-between">
              <span className="text-slate-600">Sales &amp; Mkt:</span>
              <span className="font-semibold text-slate-900">
                {
                  visibleEmployees.filter(
                    (e) => e.department === "Sales" || e.department === "Marketing"
                  ).length
                }
              </span>
            </div>
            <div className="bg-slate-50 p-2 rounded-xl border border-slate-100 flex justify-between">
              <span className="text-slate-600">P&amp;C / Ops:</span>
              <span className="font-semibold text-slate-900">
                {
                  visibleEmployees.filter(
                    (e) => e.department === "People & Culture" || e.department === "Operations"
                  ).length
                }
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* MAIN GRID: NEEDS YOUR ATTENTION (2/3) + UPCOMING (1/3) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <div className="rounded-2xl border border-slate-200/90 bg-white shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Needs Your Attention
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Prioritised approvals, upcoming joiners, scheduled departures, and connector alerts
                </p>
              </div>
              <ToneBadge
                tone={attentionTotal > 0 ? "warn" : "ok"}
                symbol={attentionTotal > 0 ? "⚠" : "✓"}
                label={attentionTotal > 0 ? `${attentionTotal} items` : "All Clear"}
              />
            </div>

            {attentionTotal === 0 ? (
              <div className="p-10 text-center space-y-2">
                <CheckCircle2 className="h-8 w-8 text-emerald-600 mx-auto" />
                <p className="text-sm font-semibold text-slate-900">
                  Everything is up to date
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  No pending approvals, failed provisioning jobs, or expiring connectors right now.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {pendingApprovals.map((apr) => {
                  const emp = db.employees.find((e) => e.id === apr.employeeId);
                  const tool = db.tools.find((t) => t.id === apr.toolId);
                  if (!emp || !tool) return null;
                  return (
                    <div
                      key={apr.id}
                      className="p-4 hover:bg-slate-50/70 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3">
                        <UserAvatar
                          name={fullName(emp)}
                          photoUrl={emp.photoUrl}
                          size="md"
                        />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/employees/${emp.id}`}
                              className="text-sm font-semibold text-slate-900 hover:text-cyan-800"
                            >
                              {fullName(emp)}
                            </Link>
                            <span className="text-xs text-slate-400">·</span>
                            <span className="text-xs text-slate-500">
                              {emp.department} · {emp.jobRole}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-700">
                            <span className="font-medium text-slate-900">{tool.name}</span>{" "}
                            access waiting for approval ({apr.vendorRole ?? apr.level})
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            Reason: {apr.reason}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <GrantStatusBadge status="PENDING_APPROVAL" />
                        <Link
                          href="/approvals"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <span>Review</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  );
                })}

                {upcomingJoiners.map((emp) => {
                  const grants = db.grants.filter(
                    (g) => g.employeeId === emp.id && g.status !== "REMOVED"
                  );
                  const readyCount = grants.filter(
                    (g) => g.status === "ACTIVE" || g.status === "SCHEDULED"
                  ).length;
                  const pendingCount = grants.filter(
                    (g) => g.status === "PENDING_APPROVAL" || g.status === "AWAITING_MANUAL"
                  ).length;

                  return (
                    <div
                      key={emp.id}
                      className="p-4 hover:bg-slate-50/70 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3">
                        <UserAvatar
                          name={fullName(emp)}
                          photoUrl={emp.photoUrl}
                          size="md"
                        />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/employees/${emp.id}`}
                              className="text-sm font-semibold text-slate-900 hover:text-cyan-800"
                            >
                              {fullName(emp)}
                            </Link>
                            <EmployeeStatusBadge status={emp.status} />
                          </div>
                          <p className="mt-0.5 text-xs text-slate-700">
                            Starts{" "}
                            <span className="font-medium text-slate-900">
                              {formatShortDate(emp.startDate)}
                            </span>{" "}
                            · {emp.department} ({emp.jobRole})
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {readyCount}/{grants.length} accesses ready
                            {pendingCount > 0 ? ` · ${pendingCount} pending action` : ""}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <ToneBadge
                          tone={readyCount === grants.length ? "ok" : "info"}
                          symbol={readyCount === grants.length ? "✓" : "⏳"}
                          label={`${readyCount}/${grants.length} accesses ready`}
                        />
                        <Link
                          href={`/employees/${emp.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <span>Inspect</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  );
                })}

                {leavingEmployees.map((emp) => {
                  const remainingManual = db.grants.filter(
                    (g) => g.employeeId === emp.id && g.status === "REMOVAL_PENDING"
                  ).length;
                  return (
                    <div
                      key={emp.id}
                      className="p-4 hover:bg-slate-50/70 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3">
                        <UserAvatar
                          name={fullName(emp)}
                          photoUrl={emp.photoUrl}
                          size="md"
                        />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/employees/${emp.id}`}
                              className="text-sm font-semibold text-slate-900 hover:text-cyan-800"
                            >
                              {fullName(emp)}
                            </Link>
                            <EmployeeStatusBadge status="LEAVING" />
                          </div>
                          <p className="mt-0.5 text-xs text-slate-700">
                            Offboarding scheduled for{" "}
                            <span className="font-medium text-slate-900">
                              {formatShortDate(emp.endDate)}
                            </span>
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {remainingManual > 0
                              ? `${remainingManual} manual account removal task awaiting completion`
                              : "All scheduled revocations queued"}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <ToneBadge
                          tone="warn"
                          symbol="⏳"
                          label={
                            remainingManual > 0
                              ? `${remainingManual} manual removal`
                              : "Scheduled"
                          }
                        />
                        <Link
                          href={`/employees/${emp.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <span>Manage</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  );
                })}

                {unhealthyTools.map((tool) => (
                  <div
                    key={tool.id}
                    className="p-4 hover:bg-slate-50/70 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3">
                      <ToolMark name={tool.name} category={tool.category} />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/tools/${tool.id}`}
                            className="text-sm font-semibold text-slate-900 hover:text-cyan-800"
                          >
                            {tool.name}
                          </Link>
                          <span className="text-xs text-slate-400">·</span>
                          <span className="text-xs text-slate-500">{tool.category}</span>
                        </div>
                        <p className="mt-0.5 text-xs text-red-700 font-medium">
                          {tool.integration.status === "AUTH_EXPIRED"
                            ? "Integration authentication expired"
                            : "Integration connection error"}
                        </p>
                        {tool.integration.lastError ? (
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {tool.integration.lastError}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <ConnectionStatusBadge status={tool.integration.status} />
                      <Link
                        href={`/tools/${tool.id}?tab=integration`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <span>Reconnect</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                ))}

                {failedGrants.map((grant) => {
                  const emp = db.employees.find((e) => e.id === grant.employeeId);
                  const tool = db.tools.find((t) => t.id === grant.toolId);
                  if (!emp || !tool) return null;
                  return (
                    <div
                      key={grant.id}
                      className="p-4 hover:bg-slate-50/70 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-50 text-red-600 border border-red-200 shrink-0">
                          <AlertTriangle className="h-4 w-4" />
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-slate-900">
                            {fullName(emp)} → {tool.name}
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600">
                            Automatic provisioning failed ({grant.vendorRole ?? grant.level}). Retry or convert to a manual task.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <GrantStatusBadge status="FAILED" />
                        <Link
                          href={`/employees/${emp.id}?tab=access`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <span>Resolve</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Open Manual Tasks Snapshot */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Open Manual Provisioning &amp; Removal Tasks
                </h3>
                <p className="text-xs text-slate-500">
                  Assigned to Tool Admins when a tool is Manual-only or requires human verification
                </p>
              </div>
              <Link
                href="/tasks"
                className="text-xs font-semibold text-cyan-700 hover:text-cyan-900"
              >
                View all tasks ({openTasks.length}) →
              </Link>
            </div>

            {openTasks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-5 text-center text-xs text-slate-500">
                No open manual provisioning or deprovisioning tasks.
              </div>
            ) : (
              <div className="space-y-2">
                {openTasks.slice(0, 3).map((task) => {
                  const assignee = db.users.find((u) => u.id === task.assigneeId);
                  return (
                    <div
                      key={task.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {task.title}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          Assigned to {assignee?.name ?? "Tool Admin"} · Due {formatShortDate(task.dueAt)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <ToneBadge
                          tone={task.intent === "DEPROVISION" ? "bad" : "warn"}
                          symbol="⏳"
                          label={task.intent === "DEPROVISION" ? "Manual Removal" : "Manual Setup"}
                        />
                        <Link
                          href="/tasks"
                          className="text-xs font-semibold text-cyan-700 hover:text-cyan-900"
                        >
                          Complete →
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* SECONDARY COLUMN: UPCOMING SCHEDULE & REVIEWS */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-cyan-700" />
                <h2 className="text-base font-semibold text-slate-900">Upcoming</h2>
              </div>
              <span className="text-xs text-slate-500">Next 30 days</span>
            </div>

            {/* Start Dates */}
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
                <UserPlus className="h-3.5 w-3.5 text-sky-600" />
                <span>Employee Start Dates</span>
              </div>
              {upcomingJoiners.length === 0 ? (
                <p className="text-xs text-slate-400">No scheduled joiners.</p>
              ) : (
                <div className="space-y-2">
                  {upcomingJoiners.map((emp) => (
                    <Link
                      key={emp.id}
                      href={`/employees/${emp.id}`}
                      className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 hover:border-slate-200 transition"
                    >
                      <div>
                        <div className="text-xs font-semibold text-slate-900">
                          {fullName(emp)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {emp.department} · {emp.jobRole}
                        </div>
                      </div>
                      <ToneBadge
                        tone="info"
                        symbol="🗓"
                        label={formatShortDate(emp.startDate)}
                      />
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {/* Scheduled Departures */}
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
                <UserMinus className="h-3.5 w-3.5 text-amber-600" />
                <span>Scheduled Departures</span>
              </div>
              {leavingEmployees.length === 0 ? (
                <p className="text-xs text-slate-400">No scheduled departures.</p>
              ) : (
                <div className="space-y-2">
                  {leavingEmployees.map((emp) => (
                    <Link
                      key={emp.id}
                      href={`/employees/${emp.id}`}
                      className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 hover:border-slate-200 transition"
                    >
                      <div>
                        <div className="text-xs font-semibold text-slate-900">
                          {fullName(emp)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {emp.department} · Effective{" "}
                          {emp.offboarding?.effectiveAt
                            ? emp.offboarding.effectiveAt.slice(11, 16)
                            : "18:00"}
                        </div>
                      </div>
                      <ToneBadge
                        tone="warn"
                        symbol="⏳"
                        label={formatShortDate(emp.endDate)}
                      />
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {/* Day 7 Post-Onboarding Checks */}
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
                <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                <span>Day 7 Onboarding Checks</span>
              </div>
              {day7PendingEmployees.length === 0 ? (
                <p className="text-xs text-slate-400">No Day 7 reviews pending.</p>
              ) : (
                <div className="space-y-2">
                  {day7PendingEmployees.slice(0, 3).map((emp) => (
                    <Link
                      key={emp.id}
                      href={`/employees/${emp.id}`}
                      className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 hover:border-slate-200 transition"
                    >
                      <div>
                        <div className="text-xs font-semibold text-slate-900">
                          {fullName(emp)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Started {formatShortDate(emp.startDate)} · Verify profile access
                        </div>
                      </div>
                      <ToneBadge tone="warn" symbol="⏳" label="Review Due" />
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {/* Temporary Access Expiration */}
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-amber-600" />
                <span>Temporary Access Expiration</span>
              </div>
              {expiringTempGrants.length === 0 ? (
                <p className="text-xs text-slate-400">No expiring temporary grants.</p>
              ) : (
                <div className="space-y-2">
                  {expiringTempGrants.map(({ grant, emp, tool }) => (
                    <Link
                      key={grant.id}
                      href={`/employees/${emp!.id}?tab=access`}
                      className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 hover:border-slate-200 transition"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {fullName(emp!)} → {tool!.name}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {grant.vendorRole ?? grant.level}
                        </div>
                      </div>
                      <ToneBadge
                        tone="warn"
                        symbol="🗓"
                        label={formatShortDate(grant.exception?.expiresAt)}
                      />
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {/* Quarterly Access Reviews */}
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
                <ClipboardCheck className="h-3.5 w-3.5 text-cyan-700" />
                <span>Governance Access Reviews</span>
              </div>
              {openReviews.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No open review campaigns.{" "}
                  <Link href="/access-reviews" className="text-cyan-700 font-medium hover:underline">
                    Start one →
                  </Link>
                </p>
              ) : (
                <div className="space-y-2">
                  {openReviews.map((rev) => {
                    const decided = rev.items.filter((i) => i.decision !== null).length;
                    return (
                      <Link
                        key={rev.id}
                        href="/access-reviews"
                        className="block rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 hover:border-slate-200 transition"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {rev.title}
                          </span>
                          <ToneBadge
                            tone="info"
                            symbol="•"
                            label={`${decided}/${rev.items.length}`}
                          />
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          Due {formatShortDate(rev.dueAt)}
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-cyan-200/80 bg-cyan-50/50 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-cyan-950">
              <CheckCircle2 className="h-4 w-4 text-cyan-700 shrink-0" />
              <span>Standardised Employee Journey</span>
            </div>
            <p className="mt-1.5 text-xs text-cyan-900/80 leading-relaxed">
              Person → Role → Recommended Access → Review → Provision → Complete.
              P&amp;C manages people; connectors and manual fallback tasks handle tool execution automatically.
            </p>
            <div className="mt-2.5 flex items-center gap-3 text-xs font-semibold text-cyan-800">
              <Link href="/access-profiles" className="hover:underline">
                Inspect Access Profiles →
              </Link>
              <Link href="/standard" className="hover:underline">
                View Standard →
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
