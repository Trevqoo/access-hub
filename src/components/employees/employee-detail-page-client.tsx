"use client";

import React, { Suspense } from "react";
import Link from "next/link";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import { EmployeeDetailClient } from "@/components/employees/employee-detail-client";
import { useAccessHub } from "@/lib/db/use-access-hub";
import { evaluateDay7Review } from "@/lib/lifecycle/engine";
import {
  canCreateEmployee,
  canEditEmployee,
  canInitiateOffboarding,
  canInitiateOnboarding,
  canInitiateRoleChange,
  canManageEmployeeDocuments,
  canRequestAdditionalAccess,
  canViewEmployee,
  canViewEmployeeDocuments,
} from "@/lib/rbac/permissions";

function EmployeeDetailPageInner({ initialId }: { initialId: string }) {
  const params = useParams<{ id?: string }>();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { db, currentUser } = useAccessHub();

  const pathId = React.useMemo(() => {
    if (pathname) {
      const parts = pathname.split("/").filter(Boolean);
      if (parts[0] === "employees" && parts[1]) {
        return decodeURIComponent(parts[1]);
      }
    }
    return params?.id ?? initialId;
  }, [pathname, params?.id, initialId]);

  const employee =
    db.employees.find((e) => e.id === pathId) ??
    db.employees.find((e) => e.id === initialId);

  if (!employee || !canViewEmployee(currentUser, employee)) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          Employee record not available
        </h2>
        <p className="text-xs text-slate-500">
          This employee does not exist or your current persona does not have permission to view this record.
        </p>
        <div>
          <Link
            href="/employees"
            className="inline-flex items-center rounded-xl bg-cyan-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cyan-800"
          >
            Back to Employees Directory
          </Link>
        </div>
      </div>
    );
  }

  const manager = employee.managerId
    ? db.employees.find((e) => e.id === employee.managerId) ?? null
    : null;

  const grants = db.grants.filter((g) => g.employeeId === employee.id);
  const activeTools = db.tools.filter((t) => !t.archived);

  const canViewDocs = canViewEmployeeDocuments(currentUser, db.settings);
  const documentAccessMode: "FULL" | "METADATA" | "NONE" = !canViewDocs
    ? "NONE"
    : currentUser.role === "VIEWER"
      ? "METADATA"
      : "FULL";
  const documents =
    documentAccessMode === "NONE"
      ? []
      : db.documents.filter((d) => d.employeeId === employee.id);

  const auditEvents = db.audit.filter((ev) => ev.targetId === employee.id);

  const day7Snapshot = evaluateDay7Review(db, employee.id);

  return (
    <EmployeeDetailClient
      employee={employee}
      manager={manager}
      allEmployees={db.employees}
      grants={grants}
      tools={activeTools}
      profiles={db.profiles}
      documents={documents}
      documentAccessMode={documentAccessMode}
      canManageDocs={canManageEmployeeDocuments(currentUser)}
      auditEvents={auditEvents}
      day7Snapshot={day7Snapshot}
      permissions={{
        canEdit: canEditEmployee(currentUser),
        canChangeRole: canInitiateRoleChange(currentUser),
        canOffboard: canInitiateOffboarding(currentUser),
        canRequestException: canRequestAdditionalAccess(currentUser, employee),
        canCreateReplacement:
          canCreateEmployee(currentUser) && canInitiateOnboarding(currentUser),
      }}
      initialTab={searchParams.get("tab") ?? undefined}
    />
  );
}

export function EmployeeDetailPageClient({ initialId }: { initialId: string }) {
  return (
    <Suspense fallback={null}>
      <EmployeeDetailPageInner initialId={initialId} />
    </Suspense>
  );
}
