"use client";

import React from "react";
import { SettingsClient } from "@/components/settings/settings-client";
import { useAccessHub } from "@/lib/db/use-access-hub";
import {
  canManageSecuritySettings,
  canManageSystemAdmins,
} from "@/lib/rbac/permissions";

export default function SettingsPage() {
  const { db, currentUser, workspace, invitations, refresh } = useAccessHub();

  return (
    <SettingsClient
      currentUser={currentUser}
      users={db.users}
      workspace={workspace}
      invitations={invitations}
      settings={db.settings}
      canManageAdmins={canManageSystemAdmins(currentUser)}
      canManageSecurity={canManageSecuritySettings(currentUser)}
      onRefreshWorkspace={refresh}
    />
  );
}
