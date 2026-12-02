"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Building2,
  Copy,
  Link2,
  Lock,
  Mail,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import {
  changeSystemAdminRoleAction,
  toggleSystemAdminStatusAction,
  updateSecuritySettingsAction,
  updateWorkspaceBrandingAction,
} from "@/app/actions";
import {
  formatDateTime,
  formatShortDate,
  SYSTEM_ROLE_INFO,
} from "@/lib/domain/helpers";
import type {
  AppUser,
  InvitationSummary,
  Settings,
  SystemRole,
  WorkspaceSummary,
} from "@/lib/domain/types";
import {
  ConfirmActionModal,
  SystemRoleBadge,
  ToneBadge,
  UserAvatar,
} from "@/components/ui/badges";
import { BrandMark } from "@/components/ui/brand-mark";

const SYSTEM_ROLES: SystemRole[] = [
  "GLOBAL_ADMIN",
  "HR_ADMIN",
  "TOOL_ADMIN",
  "MANAGER",
  "VIEWER",
];

export function SettingsClient({
  currentUser,
  users,
  workspace,
  invitations,
  settings,
  canManageAdmins,
  canManageSecurity,
  onRefreshWorkspace,
}: {
  currentUser: AppUser;
  users: AppUser[];
  workspace: WorkspaceSummary;
  invitations: InvitationSummary[];
  settings: Settings;
  canManageAdmins: boolean;
  canManageSecurity: boolean;
  onRefreshWorkspace: () => Promise<void>;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // Workspace Branding State
  const [companyName, setCompanyName] = useState(workspace.name);
  const [workEmailDomain, setWorkEmailDomain] = useState(
    workspace.workEmailDomain
  );
  const [logoUrl, setLogoUrl] = useState(workspace.logoUrl ?? "");

  // Invite Colleague modal
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteTitle, setInviteTitle] = useState("");
  const [inviteRole, setInviteRole] = useState<SystemRole>("TOOL_ADMIN");
  const [generatedInviteUrl, setGeneratedInviteUrl] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);

  // Strong confirmation for role changes / disabling
  const [confirmTarget, setConfirmTarget] = useState<{
    kind: "ROLE" | "TOGGLE_STATUS";
    user: AppUser;
    newRole?: SystemRole;
  } | null>(null);

  // Security Settings state
  const [viewerDocPolicy, setViewerDocPolicy] = useState<"NONE" | "METADATA">(
    settings.viewerDocumentPolicy
  );
  const [requireSoD, setRequireSoD] = useState<boolean>(
    settings.requireSeparationOfDuties
  );
  const [adminRequiresApproval, setAdminRequiresApproval] = useState<boolean>(
    settings.adminAlwaysRequiresApproval
  );
  const [day7Enabled, setDay7Enabled] = useState<boolean>(
    settings.day7ReviewEnabled
  );
  const [sessionTimeout, setSessionTimeout] = useState<number>(
    settings.sessionTimeoutHours
  );
  const notifyEmail = settings.notifyByEmail;

  function handleSaveBranding(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateWorkspaceBrandingAction({
        companyName: companyName.trim(),
        workEmailDomain: workEmailDomain.trim(),
        logoUrl: logoUrl.trim() ? logoUrl.trim() : null,
      });
      if (res.ok) {
        toast.success(res.message);
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleLogoFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 350_000) {
      toast.error("Logo file must be smaller than 350 KB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setLogoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleCreateInvite(e: React.FormEvent) {
    e.preventDefault();
    setInviting(true);
    try {
      const res = await fetch("/api/auth/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: inviteName,
          email: inviteEmail,
          title: inviteTitle,
          role: inviteRole,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        message: string;
        inviteUrl?: string;
      };
      if (!res.ok || !json.ok) {
        toast.error(json.message || "Could not create invitation.");
        return;
      }
      setGeneratedInviteUrl(json.inviteUrl ?? null);
      toast.success(json.message);
      setInviteName("");
      setInviteEmail("");
      setInviteTitle("");
      await onRefreshWorkspace();
    } catch {
      toast.error("Failed to create invitation.");
    } finally {
      setInviting(false);
    }
  }

  async function handleRevokeInvitation(id: string) {
    try {
      const res = await fetch(`/api/auth/invitations?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      const json = (await res.json()) as { ok: boolean; message: string };
      if (res.ok && json.ok) {
        toast.success(json.message);
        await onRefreshWorkspace();
      } else {
        toast.error(json.message);
      }
    } catch {
      toast.error("Could not revoke invitation.");
    }
  }

  function handleConfirmAdminChange() {
    if (!confirmTarget) return;
    startTransition(async () => {
      if (confirmTarget.kind === "ROLE" && confirmTarget.newRole) {
        const res = await changeSystemAdminRoleAction(
          confirmTarget.user.id,
          confirmTarget.newRole
        );
        if (res.ok) {
          toast.success(res.message);
        } else {
          toast.error(res.message);
        }
      } else if (confirmTarget.kind === "TOGGLE_STATUS") {
        const res = await toggleSystemAdminStatusAction(confirmTarget.user.id);
        if (res.ok) {
          toast.success(res.message);
        } else {
          toast.error(res.message);
        }
      }
      setConfirmTarget(null);
      router.refresh();
    });
  }

  function handleSaveSecurity(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateSecuritySettingsAction({
        viewerDocumentPolicy: viewerDocPolicy,
        requireSeparationOfDuties: requireSoD,
        adminAlwaysRequiresApproval: adminRequiresApproval,
        day7ReviewEnabled: day7Enabled,
        sessionTimeoutHours: sessionTimeout,
        notifyByEmail: notifyEmail,
      });
      if (res.ok) {
        toast.success(res.message);
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Workspace, Team &amp; Security Settings
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Customize your company branding, invite team administrators, and configure RBAC &amp; approval policies.
          </p>
        </div>

        {canManageAdmins ? (
          <button
            type="button"
            onClick={() => {
              setGeneratedInviteUrl(null);
              setInviteOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-cyan-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-cyan-800 transition cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Invite Team Member</span>
          </button>
        ) : (
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <Lock className="h-3.5 w-3.5" />
            <span>
              Signed in as {SYSTEM_ROLE_INFO[currentUser.role].label} — Only Global Admins can modify workspace settings.
            </span>
          </div>
        )}
      </div>

      {/* WORKSPACE BRANDING CARD */}
      <form
        onSubmit={handleSaveBranding}
        className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <Building2 className="h-5 w-5 text-cyan-700" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Company Identity &amp; White-Label Branding
              </h2>
              <p className="text-xs text-slate-500">
                Appears in the sidebar, email notifications, and your printable Access Lifecycle Standard.
              </p>
            </div>
          </div>
          <BrandMark logoUrl={logoUrl || null} companyName={companyName} size="md" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Company / Organization Name
            </label>
            <input
              type="text"
              required
              disabled={!canManageSecurity}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Work Email Domain
            </label>
            <input
              type="text"
              disabled={!canManageSecurity}
              value={workEmailDomain}
              onChange={(e) => setWorkEmailDomain(e.target.value)}
              placeholder="acme.com"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Company Logo URL or Upload
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                disabled={!canManageSecurity}
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://... or upload image"
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-50"
              />
              {canManageSecurity ? (
                <label className="shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
                  Upload
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/svg+xml,image/webp"
                    onChange={handleLogoFileUpload}
                    className="hidden"
                  />
                </label>
              ) : null}
            </div>
          </div>
        </div>

        {canManageSecurity ? (
          <div className="flex items-center justify-between pt-1">
            {logoUrl ? (
              <button
                type="button"
                onClick={() => setLogoUrl("")}
                className="text-xs font-medium text-slate-500 hover:text-red-700"
              >
                Reset to default icon
              </button>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={isPending}
              className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-800 cursor-pointer"
            >
              Save Company Identity
            </button>
          </div>
        ) : null}
      </form>

      {/* ADMINISTRATORS TABLE */}
      <div className="rounded-2xl border border-slate-200/90 bg-white shadow-2xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Authenticated Workspace Users ({users.length})
            </h2>
            <p className="text-xs text-slate-500">
              Active members with access to {workspace.name}’s Access Hub.
            </p>
          </div>
          <UserCheck className="h-4 w-4 text-cyan-700" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">User</th>
                <th className="py-3 px-4">System Role</th>
                <th className="py-3 px-4">Joined / Invited By</th>
                <th className="py-3 px-4">Last Login</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {users.map((u) => {
                const addedBy = u.addedById
                  ? users.find((x) => x.id === u.addedById)?.name ?? "Admin"
                  : "Workspace Founder";

                return (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <UserAvatar
                          name={u.name}
                          photoUrl={u.avatarUrl}
                          size="md"
                        />
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-900 text-sm">
                              {u.name}
                            </span>
                            {u.isPrimaryGlobalAdmin ? (
                              <ToneBadge
                                tone="brand"
                                symbol="★"
                                label="Primary Global Admin"
                              />
                            ) : null}
                          </div>
                          <div className="text-xs text-slate-500">
                            {u.email}
                            {u.title ? ` · ${u.title}` : ""}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      {canManageAdmins && !u.isPrimaryGlobalAdmin ? (
                        <select
                          value={u.role}
                          onChange={(e) =>
                            setConfirmTarget({
                              kind: "ROLE",
                              user: u,
                              newRole: e.target.value as SystemRole,
                            })
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                        >
                          {SYSTEM_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {SYSTEM_ROLE_INFO[r].label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <SystemRoleBadge role={u.role} />
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-slate-600">
                      <div>{addedBy}</div>
                      <div className="text-[11px] text-slate-400">
                        {formatShortDate(u.addedAt)}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-slate-600">
                      {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "Never"}
                    </td>

                    <td className="py-3.5 px-4">
                      <ToneBadge
                        tone={u.status === "ACTIVE" ? "ok" : "off"}
                        symbol={u.status === "ACTIVE" ? "✓" : "—"}
                        label={u.status === "ACTIVE" ? "Active" : "Disabled"}
                      />
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      {canManageAdmins &&
                      !u.isPrimaryGlobalAdmin &&
                      u.id !== currentUser.id ? (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmTarget({
                              kind: "TOGGLE_STATUS",
                              user: u,
                            })
                          }
                          className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                            u.status === "ACTIVE"
                              ? "border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                              : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          }`}
                        >
                          {u.status === "ACTIVE" ? "Disable" : "Re-enable"}
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          Protected
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* PENDING INVITATIONS */}
        {invitations.length > 0 ? (
          <div className="border-t border-slate-200 bg-slate-50/50 px-5 py-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5 text-cyan-700" />
              <span>Pending Team Invitations ({invitations.length})</span>
            </div>
            <div className="space-y-2">
              {invitations.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-900">{inv.name}</span>{" "}
                    <span className="text-slate-500">({inv.email})</span> ·{" "}
                    <span className="font-medium text-cyan-800">
                      {SYSTEM_ROLE_INFO[inv.role].label}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] text-slate-400">
                      Expires {formatShortDate(inv.expiresAt)}
                    </span>
                    {canManageAdmins ? (
                      <button
                        type="button"
                        onClick={() => void handleRevokeInvitation(inv.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-800"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Revoke</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {/* SECURITY & GOVERNANCE SETTINGS + RBAC MATRIX */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleSaveSecurity}
          className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs space-y-4"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <ShieldCheck className="h-5 w-5 text-cyan-700" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Security &amp; Governance Policies
              </h2>
              <p className="text-xs text-slate-500">
                Enforced server-side across all approval and provisioning workflows.
              </p>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <label className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3">
              <div>
                <div className="font-semibold text-slate-900">
                  Enforce Separation of Duties (4-Eyes Principle)
                </div>
                <div className="text-slate-500 mt-0.5">
                  Requesters cannot approve their own sensitive access requests unless they are the Primary Global Admin.
                </div>
              </div>
              <input
                type="checkbox"
                disabled={!canManageSecurity}
                checked={requireSoD}
                onChange={(e) => setRequireSoD(e.target.checked)}
                className="mt-1 rounded border-slate-300 text-cyan-700"
              />
            </label>

            <label className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3">
              <div>
                <div className="font-semibold text-slate-900">
                  Admin &amp; Elevated Access Always Requires Approval
                </div>
                <div className="text-slate-500 mt-0.5">
                  Routes any ADMIN or ELEVATED permission request through the Approvals queue even on automatic tools.
                </div>
              </div>
              <input
                type="checkbox"
                disabled={!canManageSecurity}
                checked={adminRequiresApproval}
                onChange={(e) => setAdminRequiresApproval(e.target.checked)}
                className="mt-1 rounded border-slate-300 text-cyan-700"
              />
            </label>

            <label className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3">
              <div>
                <div className="font-semibold text-slate-900">
                  Day 7 Post-Onboarding Access Check
                </div>
                <div className="text-slate-500 mt-0.5">
                  Schedules an automatic Day 7 verification reminder for every new joiner.
                </div>
              </div>
              <input
                type="checkbox"
                disabled={!canManageSecurity}
                checked={day7Enabled}
                onChange={(e) => setDay7Enabled(e.target.checked)}
                className="mt-1 rounded border-slate-300 text-cyan-700"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700">
                  Viewer / Auditor HR Document Visibility
                </label>
                <select
                  disabled={!canManageSecurity}
                  value={viewerDocPolicy}
                  onChange={(e) =>
                    setViewerDocPolicy(e.target.value as "NONE" | "METADATA")
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="NONE">Restricted (P&amp;C + Global Admin Only)</option>
                  <option value="METADATA">Allow Metadata Inspection</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700">
                  Session Timeout (Hours)
                </label>
                <input
                  type="number"
                  min={1}
                  max={72}
                  disabled={!canManageSecurity}
                  value={sessionTimeout}
                  onChange={(e) => setSessionTimeout(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>
          </div>

          {canManageSecurity ? (
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={isPending}
                className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-800 cursor-pointer"
              >
                Save Security Policy
              </button>
            </div>
          ) : null}
        </form>

        {/* RBAC ROLE DEFINITIONS */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Role-Based Access Control (RBAC) Matrix
          </h2>
          <p className="text-xs text-slate-500">
            Permissions are enforced server-side on every request and action across your workspace.
          </p>
          <div className="space-y-2.5">
            {SYSTEM_ROLES.map((r) => (
              <div
                key={r}
                className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3"
              >
                <div className="flex items-center justify-between">
                  <SystemRoleBadge role={r} />
                </div>
                <p className="mt-1.5 text-xs text-slate-600">
                  {SYSTEM_ROLE_INFO[r].description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* INVITE COLLEAGUE MODAL */}
      {inviteOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-cyan-700" />
                <h3 className="text-base font-semibold text-slate-900">
                  Invite Colleague to {workspace.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {generatedInviteUrl ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 space-y-2">
                  <div className="font-semibold flex items-center gap-1.5">
                    <Link2 className="h-4 w-4" />
                    <span>Invitation link ready!</span>
                  </div>
                  <p className="text-emerald-800">
                    Share this one-time link with your colleague so they can set their password and join your workspace:
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      readOnly
                      value={generatedInviteUrl}
                      className="flex-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(generatedInviteUrl);
                        toast.success("Invitation link copied!");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </button>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setGeneratedInviteUrl(null)}
                    className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Invite Another
                  </button>
                  <button
                    type="button"
                    onClick={() => setInviteOpen(false)}
                    className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-800"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreateInvite} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    placeholder="e.g. Morgan Lee"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Professional Work Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder={`colleague@${workspace.workEmailDomain || "company.com"}`}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Job Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={inviteTitle}
                    onChange={(e) => setInviteTitle(e.target.value)}
                    placeholder="e.g. Security Operations Engineer"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    System Role *
                  </label>
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as SystemRole)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    {SYSTEM_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {SYSTEM_ROLE_INFO[r].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setInviteOpen(false)}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={inviting}
                    className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-60 cursor-pointer"
                  >
                    {inviting ? "Creating Invite…" : "Generate Invite Link"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}

      {/* STRONG CONFIRMATION MODAL FOR ADMIN PERMISSION CHANGES */}
      <ConfirmActionModal
        open={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        onConfirm={handleConfirmAdminChange}
        title={
          confirmTarget?.kind === "ROLE"
            ? `Change System Role for ${confirmTarget.user.name}`
            : `${confirmTarget?.user.status === "ACTIVE" ? "Disable" : "Re-enable"} Administrator ${confirmTarget?.user.name}`
        }
        description={
          confirmTarget?.kind === "ROLE"
            ? `This will change ${confirmTarget.user.name}'s permissions from ${confirmTarget.user.role} to ${confirmTarget.newRole} and record the change in the Audit Log.`
            : `This will ${confirmTarget?.user.status === "ACTIVE" ? "disable" : "re-enable"} ${confirmTarget?.user.name}'s access and record the event in the Audit Log.`
        }
        confirmLabel="Confirm Administrator Change"
        destructive={confirmTarget?.kind === "TOGGLE_STATUS"}
        busy={isPending}
      />
    </div>
  );
}
