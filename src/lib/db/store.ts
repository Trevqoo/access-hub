import type {
  AppUser,
  Database,
  InvitationSummary,
  WorkspaceSummary,
} from "@/lib/domain/types";
import { createEmptyAccessHubDatabase } from "@/lib/db/seed";

export interface ClientWorkspaceBundle {
  db: Database;
  currentUser: AppUser;
  workspace: WorkspaceSummary;
  invitations: InvitationSummary[];
  revision: number;
}

const FALLBACK_USER: AppUser = {
  id: "pending",
  name: "Loading...",
  email: "",
  title: "",
  avatarUrl: null,
  role: "VIEWER",
  status: "ACTIVE",
  isPrimaryGlobalAdmin: false,
  lastLoginAt: null,
  addedById: null,
  addedAt: new Date(0).toISOString(),
  employeeId: null,
};

const FALLBACK_BUNDLE: ClientWorkspaceBundle = {
  db: createEmptyAccessHubDatabase({
    companyName: "Access Hub",
    adminUser: FALLBACK_USER,
  }),
  currentUser: FALLBACK_USER,
  workspace: {
    id: "pending",
    name: "Access Hub",
    slug: "access-hub",
    workEmailDomain: "",
    logoUrl: null,
    brandColor: "#0e7490",
    createdAt: new Date(0).toISOString(),
  },
  invitations: [],
  revision: 0,
};

declare global {
  var __accessHubBundle: ClientWorkspaceBundle | undefined;
}

let storeRevision = 0;
let hydrated = false;
let loadingPromise: Promise<void> | null = null;
let authStatus: "loading" | "authenticated" | "unauthenticated" = "loading";
const listeners = new Set<() => void>();

export function subscribeStore(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyStoreListeners(): void {
  storeRevision += 1;
  for (const listener of listeners) {
    listener();
  }
}

export function getStoreRevision(): number {
  return storeRevision;
}

export function getAuthStatus(): "loading" | "authenticated" | "unauthenticated" {
  return authStatus;
}

export function getWorkspaceBundle(): ClientWorkspaceBundle {
  return globalThis.__accessHubBundle ?? FALLBACK_BUNDLE;
}

export function applyServerBundle(bundle: ClientWorkspaceBundle): void {
  globalThis.__accessHubBundle = bundle;
  hydrated = true;
  authStatus = "authenticated";
  notifyStoreListeners();
}

export function clearClientWorkspaceStore(): void {
  globalThis.__accessHubBundle = undefined;
  hydrated = false;
  loadingPromise = null;
  authStatus = "loading";
  notifyStoreListeners();
}

export function markUnauthenticated(): void {
  globalThis.__accessHubBundle = undefined;
  hydrated = false;
  loadingPromise = null;
  authStatus = "unauthenticated";
  notifyStoreListeners();
}

export async function hydrateWorkspaceFromServer(force = false): Promise<void> {
  if (typeof window === "undefined") return;
  if (hydrated && !force) return;
  if (loadingPromise && !force) return loadingPromise;

  loadingPromise = (async () => {
    try {
      const res = await fetch("/api/workspace", {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });
      if (res.status === 401) {
        authStatus = "unauthenticated";
        notifyStoreListeners();
        return;
      }
      if (!res.ok) {
        return;
      }
      const json = (await res.json()) as {
        ok: boolean;
        bundle?: ClientWorkspaceBundle;
      };
      if (json.ok && json.bundle) {
        applyServerBundle(json.bundle);
      }
    } catch {
      // Network error; retain current state
    } finally {
      loadingPromise = null;
    }
  })();

  return loadingPromise;
}
