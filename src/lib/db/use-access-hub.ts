"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  getAuthStatus,
  getStoreRevision,
  getWorkspaceBundle,
  hydrateWorkspaceFromServer,
  subscribeStore,
} from "@/lib/db/store";
import type {
  AppUser,
  Database,
  InvitationSummary,
  WorkspaceSummary,
} from "@/lib/domain/types";

export function useAccessHub(): {
  db: Database;
  currentUser: AppUser;
  workspace: WorkspaceSummary;
  invitations: InvitationSummary[];
  isLoading: boolean;
  isUnauthenticated: boolean;
  revision: number;
  refresh: () => Promise<void>;
} {
  const revision = useSyncExternalStore(
    subscribeStore,
    getStoreRevision,
    getStoreRevision
  );

  useEffect(() => {
    void hydrateWorkspaceFromServer();
  }, []);

  const bundle = getWorkspaceBundle();
  const status = getAuthStatus();

  return {
    db: bundle.db,
    currentUser: bundle.currentUser,
    workspace: bundle.workspace,
    invitations: bundle.invitations,
    isLoading: status === "loading",
    isUnauthenticated: status === "unauthenticated",
    revision,
    refresh: () => hydrateWorkspaceFromServer(true),
  };
}
