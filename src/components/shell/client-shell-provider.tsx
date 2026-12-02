"use client";

import React, { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AppShell, type GlobalSearchItem } from "@/components/shell/app-shell";
import { useAccessHub } from "@/lib/db/use-access-hub";
import { fullName, GRANT_STATUS_INFO } from "@/lib/domain/helpers";
import { getVisibleEmployees } from "@/lib/rbac/permissions";

const AUTH_ROUTES = ["/login", "/signup", "/accept-invite"];

export function ClientShellProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const isAuthPage = AUTH_ROUTES.some((r) => pathname?.startsWith(r));
  const { db, currentUser, workspace, isLoading, isUnauthenticated } =
    useAccessHub();

  useEffect(() => {
    if (!isAuthPage && isUnauthenticated) {
      router.replace(`/login?next=${encodeURIComponent(pathname || "/")}`);
    }
  }, [isAuthPage, isUnauthenticated, pathname, router]);

  if (isAuthPage) {
    return <>{children}</>;
  }

  if (isLoading || isUnauthenticated || currentUser.id === "pending") {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 rounded-full border-2 border-cyan-700 border-t-transparent animate-spin" />
          <p className="text-xs font-medium text-slate-500">
            Loading workspace…
          </p>
        </div>
      </div>
    );
  }

  const visibleEmployees = getVisibleEmployees(currentUser, db.employees);
  const activeTools = db.tools.filter((t) => !t.archived);

  const searchItems: GlobalSearchItem[] = [];

  for (const emp of visibleEmployees) {
    const name = fullName(emp);
    searchItems.push({
      id: `emp-${emp.id}`,
      category: "Employees",
      title: name,
      subtitle: `Employee · ${emp.department} · ${emp.jobRole} · ${emp.email}`,
      href: `/employees/${emp.id}`,
      keywords: `${name} ${emp.email} ${emp.department} ${emp.jobRole} ${emp.status} ${emp.location}`,
      employeeStatus: emp.status,
    });
  }

  for (const tool of activeTools) {
    searchItems.push({
      id: `tool-${tool.id}`,
      category: "SaaS Tools",
      title: tool.name,
      subtitle: `Tool · ${tool.category} · ${tool.accessMode.replace("_", " ")}`,
      href: `/tools/${tool.id}`,
      keywords: `${tool.name} ${tool.vendor} ${tool.category} ${tool.integration.method} ${tool.accessMode}`,
    });
  }

  for (const grant of db.grants) {
    if (grant.status === "REMOVED") continue;
    const emp = visibleEmployees.find((e) => e.id === grant.employeeId);
    const tool = activeTools.find((t) => t.id === grant.toolId);
    if (!emp || !tool) continue;
    const empName = fullName(emp);
    searchItems.push({
      id: `grant-${grant.id}`,
      category: "Employee Access",
      title: `${empName} → ${tool.name}`,
      subtitle: `${GRANT_STATUS_INFO[grant.status].label} · ${grant.vendorRole ?? grant.level} · ${grant.reasonLabel}`,
      href: `/employees/${emp.id}`,
      keywords: `${empName} ${tool.name} ${grant.status} ${grant.level} ${grant.vendorRole ?? ""}`,
      grantStatus: grant.status,
    });
  }

  for (const prof of db.profiles) {
    searchItems.push({
      id: `prof-${prof.id}`,
      category: "Access Profiles",
      title: prof.name,
      subtitle: `Access Profile · ${prof.department ?? "All Employees"}${prof.jobRole ? ` · ${prof.jobRole}` : ""} · ${prof.entries.length} tools`,
      href: `/access-profiles?profile=${prof.id}`,
      keywords: `${prof.name} ${prof.department ?? "All"} ${prof.jobRole ?? ""} access profile`,
    });
  }

  for (const apr of db.approvals.filter((a) => a.status === "PENDING")) {
    const emp = db.employees.find((e) => e.id === apr.employeeId);
    const tool = db.tools.find((t) => t.id === apr.toolId);
    if (!emp || !tool) continue;
    searchItems.push({
      id: `apr-${apr.id}`,
      category: "Approvals & Tasks",
      title: `Approval: ${fullName(emp)} → ${tool.name}`,
      subtitle: `${apr.requestId} · ${apr.vendorRole ?? apr.level} · ${apr.reason}`,
      href: "/approvals",
      keywords: `${fullName(emp)} ${tool.name} ${apr.requestId} approval pending`,
      grantStatus: "PENDING_APPROVAL",
    });
  }

  for (const task of db.tasks.filter(
    (t) => t.status !== "COMPLETED" && t.status !== "CANCELLED"
  )) {
    searchItems.push({
      id: `task-${task.id}`,
      category: "Approvals & Tasks",
      title: `Task: ${task.title}`,
      subtitle: `${task.status} · Due ${task.dueAt}`,
      href: "/tasks",
      keywords: `${task.title} ${task.description} manual task`,
    });
  }

  for (const admin of db.users) {
    searchItems.push({
      id: `admin-${admin.id}`,
      category: "Administrators",
      title: admin.name,
      subtitle: `System Admin · ${admin.role.replace("_", " ")} · ${admin.email}`,
      href: "/settings",
      keywords: `${admin.name} ${admin.email} ${admin.role} ${admin.title} administrator`,
    });
  }

  const counts = {
    pendingApprovals: db.approvals.filter((a) => a.status === "PENDING").length,
    openTasks: db.tasks.filter(
      (t) =>
        t.status === "TODO" ||
        t.status === "IN_PROGRESS" ||
        t.status === "BLOCKED"
    ).length,
    attentionTools: activeTools.filter(
      (t) =>
        t.integration.status === "AUTH_EXPIRED" ||
        t.integration.status === "CONNECTION_ERROR" ||
        t.integration.status === "NEEDS_ATTENTION"
    ).length,
  };

  return (
    <AppShell
      currentUser={currentUser}
      workspace={workspace}
      notifications={db.notifications}
      searchItems={searchItems}
      counts={counts}
    >
      {children}
    </AppShell>
  );
}
