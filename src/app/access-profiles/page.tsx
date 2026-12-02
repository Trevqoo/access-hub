"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AccessProfilesClient } from "@/components/profiles/access-profiles-client";
import { useAccessHub } from "@/lib/db/use-access-hub";
import { canManageAccessProfiles } from "@/lib/rbac/permissions";

function AccessProfilesPageInner() {
  const searchParams = useSearchParams();
  const { db, currentUser } = useAccessHub();

  const activeTools = db.tools.filter((t) => !t.archived);

  return (
    <AccessProfilesClient
      profiles={db.profiles}
      tools={activeTools}
      employees={db.employees}
      canManage={canManageAccessProfiles(currentUser)}
      initialProfileId={searchParams.get("profile") ?? undefined}
    />
  );
}

export default function AccessProfilesPage() {
  return (
    <Suspense fallback={null}>
      <AccessProfilesPageInner />
    </Suspense>
  );
}

