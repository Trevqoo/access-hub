"use client";

import React from "react";
import {
  ApprovalsClient,
  type ApprovalPermissionMap,
} from "@/components/approvals/approvals-client";
import { useAccessHub } from "@/lib/db/use-access-hub";
import { evaluateApprovalPermission } from "@/lib/rbac/permissions";

export default function ApprovalsPage() {
  const { db, currentUser } = useAccessHub();

  const permissionMap: ApprovalPermissionMap = {};
  for (const apr of db.approvals) {
    const tool = db.tools.find((t) => t.id === apr.toolId);
    const emp = db.employees.find((e) => e.id === apr.employeeId) ?? null;
    if (!tool || !emp) {
      permissionMap[apr.id] = { allowed: false, reason: "Tool or employee not found." };
      continue;
    }
    permissionMap[apr.id] = evaluateApprovalPermission(
      currentUser,
      apr,
      tool,
      emp,
      db.settings
    );
  }

  return (
    <ApprovalsClient
      approvals={db.approvals}
      employees={db.employees}
      tools={db.tools}
      users={db.users}
      permissionMap={permissionMap}
    />
  );
}

