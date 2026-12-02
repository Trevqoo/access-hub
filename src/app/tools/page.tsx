"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ToolsClient } from "@/components/tools/tools-client";
import { SAAS_CATALOGUE } from "@/lib/catalogue";
import { useAccessHub } from "@/lib/db/use-access-hub";
import { canAddNewTool } from "@/lib/rbac/permissions";

function ToolsPageInner() {
  const searchParams = useSearchParams();
  const { db, currentUser } = useAccessHub();

  const activeTools = db.tools.filter((t) => !t.archived);

  return (
    <ToolsClient
      tools={activeTools}
      grants={db.grants}
      users={db.users}
      catalogue={SAAS_CATALOGUE}
      canAddTool={canAddNewTool(currentUser)}
      initialAction={searchParams.get("action") ?? undefined}
    />
  );
}

export default function ToolsPage() {
  return (
    <Suspense fallback={null}>
      <ToolsPageInner />
    </Suspense>
  );
}

