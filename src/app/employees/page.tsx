"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { EmployeesClient } from "@/components/employees/employees-client";
import { useAccessHub } from "@/lib/db/use-access-hub";
import {
  canCreateEmployee,
  canInitiateOnboarding,
  getVisibleEmployees,
} from "@/lib/rbac/permissions";

function EmployeesPageInner() {
  const searchParams = useSearchParams();
  const { db, currentUser } = useAccessHub();

  const visibleEmployees = getVisibleEmployees(currentUser, db.employees);
  const activeTools = db.tools.filter((t) => !t.archived);

  return (
    <EmployeesClient
      currentUser={currentUser}
      employees={visibleEmployees}
      allEmployeesForManagers={db.employees}
      grants={db.grants}
      tools={activeTools}
      profiles={db.profiles}
      canCreate={canCreateEmployee(currentUser) && canInitiateOnboarding(currentUser)}
      workEmailDomain={db.settings.workEmailDomain}
      initialAction={searchParams.get("action") ?? undefined}
      initialStateFilter={searchParams.get("state") ?? undefined}
      initialReplacementEmployeeId={searchParams.get("replace") ?? undefined}
    />
  );
}

export default function EmployeesPage() {
  return (
    <Suspense fallback={null}>
      <EmployeesPageInner />
    </Suspense>
  );
}

