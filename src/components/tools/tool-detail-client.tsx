"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft,
  BookOpen,
  ExternalLink,
  KeyRound,
  PlugZap,
  RefreshCw,
  Trash2,
  Unplug,
  Wrench,
} from "lucide-react";
import {
  deleteCustomToolAction,
  disconnectToolIntegrationAction,
  reconnectToolIntegrationAction,
  rotateToolCredentialsAction,
  setToolMockScenarioAction,
  testToolConnectionAction,
  updateToolConfigurationAction,
} from "@/app/actions";
import {
  CAPABILITY_KEYS,
  CAPABILITY_LABELS,
  CAPABILITY_STATE_INFO,
  CONNECTION_METHOD_INFO,
  VERIFICATION_STATUS_INFO,
  type CapabilityKey,
  type CapabilityState,
  type ConnectionMethod,
  type IntegrationGuide,
  type VerificationStatus,
} from "@/lib/catalogue";
import {
  ACCESS_LEVEL_INFO,
  formatDateTime,
  formatShortDate,
  fullName,
} from "@/lib/domain/helpers";
import type {
  AccessGrant,
  AccessLevel,
  ApprovalPolicy,
  AppUser,
  AuditEvent,
  Employee,
  MockScenario,
  Tool,
} from "@/lib/domain/types";
import {
  AccessLevelBadge,
  ConfirmActionModal,
  ConnectionStatusBadge,
  GrantStatusBadge,
  TechnicalTermBadge,
  ToneBadge,
  ToolMark,
  UserAvatar,
} from "@/components/ui/badges";

export function ToolDetailClient({
  tool,
  capabilities,
  verificationStatus,
  guide,
  supportedMethods,
  grants,
  employees,
  users,
  auditEvents,
  licenceSnapshot,
  permissions,
  initialTab,
}: {
  tool: Tool;
  capabilities: Record<CapabilityKey, CapabilityState>;
  verificationStatus: VerificationStatus;
  guide: IntegrationGuide;
  supportedMethods: ConnectionMethod[];
  grants: AccessGrant[];
  employees: Employee[];
  users: AppUser[];
  auditEvents: AuditEvent[];
  licenceSnapshot: {
    activeCount: number;
    inactiveOver30DaysCount: number;
    purchasedSeats: number | null;
    source: "PROVIDER_API" | "INTERNAL_RECORD";
  };
  permissions: {
    canConfigure: boolean;
    canTestOrReconnect: boolean;
    canRotateOrDisconnect: boolean;
    canDeleteCustom: boolean;
  };
  initialTab?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [activeTab, setActiveTab] = useState<
    "overview" | "rules" | "admins" | "integration" | "users" | "activity"
  >(
    initialTab === "rules" ||
      initialTab === "admins" ||
      initialTab === "integration" ||
      initialTab === "users" ||
      initialTab === "activity"
      ? initialTab
      : "overview"
  );

  // Configuration State
  const [accessMode, setAccessMode] = useState<Tool["accessMode"]>(
    tool.accessMode
  );
  const [provisioning, setProvisioning] = useState<Tool["provisioning"]>(
    tool.provisioning
  );
  const [approvalPolicy, setApprovalPolicy] = useState<ApprovalPolicy>(
    tool.approvalPolicy
  );
  const [primaryAdminId, setPrimaryAdminId] = useState<string>(
    tool.primaryAdminId ?? users[0]?.id ?? ""
  );
  const [backupAdminIds, setBackupAdminIds] = useState<string[]>(
    tool.backupAdminIds
  );
  const approverIds = tool.approverIds;
  const [purchasedSeats, setPurchasedSeats] = useState<string>(
    tool.purchasedSeats ? String(tool.purchasedSeats) : ""
  );
  const [manualInstructions, setManualInstructions] = useState<string>(
    tool.manualInstructions
  );
  const [roleMap, setRoleMap] = useState<Partial<Record<AccessLevel, string>>>(
    tool.vendorRoleMap
  );

  // Integration Reconnect State
  const [reconnectMethod, setReconnectMethod] = useState<ConnectionMethod>(
    tool.integration.method
  );
  const [reconnectSecret, setReconnectSecret] = useState<string>("");
  const [disconnectModalOpen, setDisconnectModalOpen] = useState(false);
  const [deleteCustomModalOpen, setDeleteCustomModalOpen] = useState(false);

  const activeGrants = grants.filter((g) => g.status !== "REMOVED");
  const verBadge = VERIFICATION_STATUS_INFO[verificationStatus];
  const primaryAdmin = users.find((u) => u.id === tool.primaryAdminId);

  function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateToolConfigurationAction({
        toolId: tool.id,
        accessMode,
        provisioning,
        approvalPolicy,
        primaryAdminId,
        backupAdminIds,
        approverIds,
        purchasedSeats: purchasedSeats ? Number(purchasedSeats) : null,
        manualInstructions,
        vendorRoleMap: roleMap,
      });
      if (res.ok) {
        toast.success(res.message);
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleSwitchToManualFallback() {
    startTransition(async () => {
      const res = await updateToolConfigurationAction({
        toolId: tool.id,
        accessMode: "MANUAL",
        provisioning: "MANUAL",
        approvalPolicy,
        primaryAdminId,
        backupAdminIds,
        approverIds,
        purchasedSeats: purchasedSeats ? Number(purchasedSeats) : null,
        manualInstructions,
        vendorRoleMap: roleMap,
      });
      if (res.ok) {
        setAccessMode("MANUAL");
        setProvisioning("MANUAL");
        toast.success(
          `${tool.name} switched to Manual Provisioning fallback. Access changes will create tasks for ${primaryAdmin?.name ?? "the Tool Admin"}.`
        );
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleTestConnection() {
    startTransition(async () => {
      const res = await testToolConnectionAction(tool.id);
      if (res.ok) {
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
      router.refresh();
    });
  }

  function handleReconnect(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await reconnectToolIntegrationAction({
        toolId: tool.id,
        method: reconnectMethod,
        secretToken: reconnectSecret.trim() || null,
      });
      if (res.ok) {
        toast.success(res.message);
        setReconnectSecret("");
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleRotateCredentials() {
    startTransition(async () => {
      const res = await rotateToolCredentialsAction(tool.id);
      if (res.ok) {
        toast.success(res.message);
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleDisconnect() {
    startTransition(async () => {
      const res = await disconnectToolIntegrationAction(tool.id);
      if (res.ok) {
        toast.success(res.message);
        setDisconnectModalOpen(false);
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleScenarioChange(scenario: MockScenario) {
    startTransition(async () => {
      const res = await setToolMockScenarioAction(tool.id, scenario);
      if (res.ok) {
        toast.success(res.message);
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleDeleteCustomTool() {
    startTransition(async () => {
      const res = await deleteCustomToolAction(tool.id);
      if (res.ok) {
        toast.success(res.message);
        router.push("/tools");
      } else {
        toast.error(res.message);
      }
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/tools"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Tools Directory</span>
        </Link>
      </div>

      {/* HEADER */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-4">
            <ToolMark name={tool.name} category={tool.category} size="lg" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-semibold text-slate-900">
                  {tool.name}
                </h1>
                <ConnectionStatusBadge status={tool.integration.status} />
                <ToneBadge tone={verBadge.tone} label={verBadge.label} />
                {tool.isCustom ? (
                  <ToneBadge
                    tone="brand"
                    label="Confirmed by Administrator"
                  />
                ) : null}
              </div>
              <p className="mt-1 text-xs text-slate-600">{tool.description}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                <span>
                  Vendor: <strong className="text-slate-800">{tool.vendor}</strong>
                </span>
                <span>·</span>
                <span>
                  Category: <strong className="text-slate-800">{tool.category}</strong>
                </span>
                <span>·</span>
                <span>
                  Owner:{" "}
                  <strong className="text-slate-800">
                    {primaryAdmin?.name ?? "Unassigned"}
                  </strong>
                </span>
                {tool.documentationUrl ? (
                  <>
                    <span>·</span>
                    <a
                      href={tool.documentationUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-cyan-800 hover:underline"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>Official Documentation</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {permissions.canTestOrReconnect ? (
              <button
                type="button"
                disabled={isPending}
                onClick={handleTestConnection}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isPending ? "animate-spin" : ""}`}
                />
                <span>Test Connection</span>
              </button>
            ) : null}

            {permissions.canConfigure && tool.provisioning !== "MANUAL" ? (
              <button
                type="button"
                disabled={isPending}
                onClick={handleSwitchToManualFallback}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Wrench className="h-3.5 w-3.5 text-amber-600" />
                <span>Use Manual Provisioning Instead</span>
              </button>
            ) : null}

            {permissions.canDeleteCustom && tool.isCustom ? (
              <button
                type="button"
                onClick={() => setDeleteCustomModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete Custom Tool</span>
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* TABS */}
      <div className="border-b border-slate-200 flex flex-wrap items-center gap-2">
        {(
          [
            { id: "overview", label: "Overview & Capabilities" },
            { id: "rules", label: "Access Rules & Roles" },
            { id: "admins", label: "Admins & Approvers" },
            { id: "integration", label: "Integration & Guide" },
            { id: "users", label: `Users (${activeGrants.length})` },
            { id: "activity", label: `Activity (${auditEvents.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition ${
              activeTab === t.id
                ? "border-cyan-700 text-cyan-900"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW & CAPABILITY MATRIX + LICENCE LEDGER */}
      {activeTab === "overview" ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Provider Capability Matrix
                </h2>
                <p className="text-xs text-slate-500">
                  Explicitly distinguishes between Supported, Plan-Dependent, Manual, Not Supported, and Unknown capabilities.
                </p>
              </div>
              <ToneBadge tone={verBadge.tone} label={verBadge.label} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {CAPABILITY_KEYS.map((key) => {
                const state = capabilities[key];
                const info = CAPABILITY_STATE_INFO[state];
                return (
                  <div
                    key={key}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 flex items-center justify-between gap-2"
                  >
                    <span className="text-xs font-medium text-slate-800">
                      {CAPABILITY_LABELS[key]}
                    </span>
                    <ToneBadge
                      tone={info.tone}
                      label={info.label}
                      title={info.description}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Seat & Licence Usage Card (Section 51) */}
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Licence &amp; Seat Usage
                </h2>
                <ToneBadge
                  tone={
                    licenceSnapshot.source === "PROVIDER_API" ? "ok" : "info"
                  }
                  label={
                    licenceSnapshot.source === "PROVIDER_API"
                      ? "Provider API Sync"
                      : "Internal Ledger"
                  }
                />
              </div>

              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-xl font-semibold text-slate-900">
                    {licenceSnapshot.activeCount}
                  </div>
                  <div className="text-[11px] text-slate-500">Active Users</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-xl font-semibold text-slate-900">
                    {licenceSnapshot.purchasedSeats ?? "—"}
                  </div>
                  <div className="text-[11px] text-slate-500">Purchased Seats</div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs text-slate-600 space-y-1">
                <div className="flex justify-between">
                  <span>Available Seats:</span>
                  <strong className="text-slate-900">
                    {licenceSnapshot.purchasedSeats !== null
                      ? Math.max(
                          0,
                          licenceSnapshot.purchasedSeats -
                            licenceSnapshot.activeCount
                        )
                      : "Unlimited / Usage-based"}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span>Inactive &gt; 30 Days:</span>
                  <strong className="text-amber-800">
                    {licenceSnapshot.inactiveOver30DaysCount} user(s)
                  </strong>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                {licenceSnapshot.source === "PROVIDER_API"
                  ? "This provider supports reading licence usage via API/SCIM."
                  : "This provider does not expose a public licence-count endpoint; seat usage is calculated from active Access Hub grants and admin-entered contract seats."}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {/* TAB 2: ACCESS RULES & ROLE MAPPING */}
      {activeTab === "rules" ? (
        <form
          onSubmit={handleSaveConfig}
          className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Tool Access Mode
              </label>
              <select
                disabled={!permissions.canConfigure}
                value={accessMode}
                onChange={(e) =>
                  setAccessMode(e.target.value as Tool["accessMode"])
                }
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="AUTOMATIC">Automatic Provisioning</option>
                <option value="APPROVAL_REQUIRED">Approval Required</option>
                <option value="MANUAL">Manual Provisioning Only</option>
                <option value="NOT_CONNECTED">Not Connected</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Execution Engine
              </label>
              <select
                disabled={!permissions.canConfigure}
                value={provisioning}
                onChange={(e) =>
                  setProvisioning(e.target.value as Tool["provisioning"])
                }
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="CONNECTOR">Automated Connector</option>
                <option value="MANUAL">Manual Task Queue</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Approval Policy (Section 44)
              </label>
              <select
                disabled={!permissions.canConfigure}
                value={approvalPolicy}
                onChange={(e) =>
                  setApprovalPolicy(e.target.value as ApprovalPolicy)
                }
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="ANY_ONE">Any Authorised Tool Approver</option>
                <option value="SPECIFIC_ADMIN">Specific Primary Tool Admin</option>
                <option value="TWO_APPROVERS">Two Approvers Required (4-Eyes)</option>
                <option value="MANAGER_AND_ADMIN">Line Manager + Tool Admin</option>
                <option value="GLOBAL_ADMIN_ONLY">Global Admin Only</option>
              </select>
            </div>
          </div>

          {/* Standardised Level -> Vendor Role Map */}
          <div>
            <h3 className="text-xs font-semibold text-slate-900 mb-2">
              Standardised Access Level → Vendor Role Mapping (Section 15)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              {(
                ["VIEW_ONLY", "STANDARD", "ELEVATED", "ADMIN"] as AccessLevel[]
              ).map((lvl) => (
                <div
                  key={lvl}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
                >
                  <div className="text-xs font-semibold text-slate-800">
                    {ACCESS_LEVEL_INFO[lvl].label}
                  </div>
                  <input
                    type="text"
                    disabled={!permissions.canConfigure}
                    value={roleMap[lvl] ?? ""}
                    onChange={(e) =>
                      setRoleMap((prev) => ({
                        ...prev,
                        [lvl]: e.target.value,
                      }))
                    }
                    placeholder="Vendor role name"
                    className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Manual Provisioning Runbook / Fallback Instructions
            </label>
            <textarea
              rows={2}
              disabled={!permissions.canConfigure}
              value={manualInstructions}
              onChange={(e) => setManualInstructions(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          {permissions.canConfigure ? (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isPending}
                className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-800"
              >
                Save Access Rules
              </button>
            </div>
          ) : null}
        </form>
      ) : null}

      {/* TAB 3: ADMINS & APPROVERS (Section 43) */}
      {activeTab === "admins" ? (
        <form
          onSubmit={handleSaveConfig}
          className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Primary Tool Admin
              </label>
              <select
                disabled={!permissions.canConfigure}
                value={primaryAdminId}
                onChange={(e) => setPrimaryAdminId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                {users
                  .filter((u) => u.status === "ACTIVE")
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.email})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Backup Tool Admin (Failover)
              </label>
              <select
                disabled={!permissions.canConfigure}
                value={backupAdminIds[0] ?? ""}
                onChange={(e) =>
                  setBackupAdminIds(e.target.value ? [e.target.value] : [])
                }
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="">None</option>
                {users
                  .filter((u) => u.status === "ACTIVE")
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.email})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Contracted Seats
              </label>
              <input
                type="number"
                disabled={!permissions.canConfigure}
                value={purchasedSeats}
                onChange={(e) => setPurchasedSeats(e.target.value)}
                placeholder="Unlimited"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 flex items-center justify-between">
            <div>
              <strong>Tool Ownership Review Schedule:</strong> Last reviewed{" "}
              {formatShortDate(tool.lastReviewedAt)} · Next review due{" "}
              {formatShortDate(tool.nextReviewAt)}
            </div>
            {permissions.canConfigure ? (
              <button
                type="submit"
                disabled={isPending}
                className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-800"
              >
                Save Ownership
              </button>
            ) : null}
          </div>
        </form>
      ) : null}

      {/* TAB 4: INTEGRATION, CREDENTIAL VAULT & GUIDE */}
      {activeTab === "integration" ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-5">
            {/* Step-by-Step Integration Guide (Section 35) */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Integration Guide — {guide.methodLabel}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {guide.methodExplanation}
                  </p>
                </div>
                <TechnicalTermBadge
                  conceptKey={
                    tool.integration.method === "OAUTH2"
                      ? "OAUTH"
                      : tool.integration.method
                  }
                  labelOverride={guide.methodLabel}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="font-semibold text-slate-900 mb-1.5">
                    Before You Connect
                  </div>
                  <ul className="space-y-1 text-slate-600 list-disc list-inside">
                    {guide.beforeYouConnect.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="font-semibold text-slate-900 mb-1.5">
                    Connection Steps
                  </div>
                  <ol className="space-y-1 text-slate-600 list-decimal list-inside">
                    {guide.steps.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ol>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                <span className="text-slate-500">{guide.fallbackNote}</span>
                {guide.officialDocsUrl ? (
                  <a
                    href={guide.officialDocsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-cyan-800 hover:underline"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>Open Official Provider Documentation</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : null}
              </div>
            </div>

            {/* Reconnect / Credential Rotation Form */}
            {permissions.canTestOrReconnect ? (
              <form
                onSubmit={handleReconnect}
                className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-4"
              >
                <h3 className="text-sm font-semibold text-slate-900">
                  Reconnect or Update Connector Authentication
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Connection Method
                    </label>
                    <select
                      value={reconnectMethod}
                      onChange={(e) =>
                        setReconnectMethod(e.target.value as ConnectionMethod)
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      {supportedMethods.map((m) => (
                        <option key={m} value={m}>
                          {CONNECTION_METHOD_INFO[m].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      New API Token / OAuth Client Secret (Optional)
                    </label>
                    <input
                      type="password"
                      value={reconnectSecret}
                      onChange={(e) => setReconnectSecret(e.target.value)}
                      placeholder="Stored encrypted server-side…"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={isPending}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-800"
                    >
                      <PlugZap className="h-3.5 w-3.5" />
                      <span>Reconnect Integration</span>
                    </button>

                    {permissions.canRotateOrDisconnect ? (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={handleRotateCredentials}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <KeyRound className="h-3.5 w-3.5 text-cyan-700" />
                        <span>Rotate Credentials</span>
                      </button>
                    ) : null}
                  </div>

                  {permissions.canRotateOrDisconnect &&
                  tool.integration.status !== "NOT_CONFIGURED" ? (
                    <button
                      type="button"
                      onClick={() => setDisconnectModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                    >
                      <Unplug className="h-3.5 w-3.5" />
                      <span>Disconnect</span>
                    </button>
                  ) : null}
                </div>
              </form>
            ) : null}
          </div>

          {/* RIGHT COLUMN: VAULT STATUS & DEMO SCENARIO SIMULATOR */}
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-3 text-xs">
              <h3 className="text-sm font-semibold text-slate-900">
                Connector Security &amp; Health
              </h3>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Status</span>
                <ConnectionStatusBadge status={tool.integration.status} />
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Masked Credential</span>
                <span className="font-mono font-semibold text-slate-800">
                  {tool.integration.credentialHint ?? "None (Manual)"}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Last Health Check</span>
                <span className="text-slate-800">
                  {formatDateTime(tool.integration.lastCheckAt)}
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Credential Rotated</span>
                <span className="text-slate-800">
                  {formatShortDate(tool.integration.credentialRotatedAt)}
                </span>
              </div>
            </div>

            {permissions.canTestOrReconnect ? (
              <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Demo Connector Scenario Simulator
                </h3>
                <p className="text-xs text-slate-500">
                  Simulate connector failures to verify how Access Hub surfaces alerts and falls back to manual tasks:
                </p>
                <div className="grid grid-cols-1 gap-1.5">
                  {(
                    [
                      { key: "HEALTHY", label: "✓ Healthy Connection" },
                      { key: "AUTH_EXPIRED", label: "⚠ Expired OAuth / API Token" },
                      { key: "UNREACHABLE", label: "✕ Provider Unreachable (503)" },
                      {
                        key: "PROVISIONING_FAILURE",
                        label: "✕ Provisioning Failure (422)",
                      },
                    ] as const
                  ).map((sc) => (
                    <button
                      key={sc.key}
                      type="button"
                      disabled={isPending}
                      onClick={() => handleScenarioChange(sc.key)}
                      className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                        tool.integration.scenario === sc.key
                          ? "border-cyan-700 bg-cyan-50 text-cyan-950"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* TAB 5: USERS */}
      {activeTab === "users" ? (
        <div className="rounded-2xl border border-slate-200/90 bg-white shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Access Level &amp; Role</th>
                  <th className="py-3 px-4">Source / Profile</th>
                  <th className="py-3 px-4">Last Activity</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {activeGrants.map((g) => {
                  const emp = employees.find((e) => e.id === g.employeeId);
                  if (!emp) return null;
                  return (
                    <tr key={g.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <Link
                          href={`/employees/${emp.id}`}
                          className="flex items-center gap-2.5"
                        >
                          <UserAvatar
                            name={fullName(emp)}
                            photoUrl={emp.photoUrl}
                            size="sm"
                          />
                          <div>
                            <div className="text-xs font-semibold text-slate-900 hover:text-cyan-800">
                              {fullName(emp)}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {emp.email}
                            </div>
                          </div>
                        </Link>
                      </td>
                      <td className="py-3 px-4">
                        <AccessLevelBadge
                          level={g.level}
                          vendorRole={g.vendorRole}
                          showVendorRole
                        />
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {g.reasonLabel}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500">
                        {formatShortDate(g.lastUsedAt)}
                      </td>
                      <td className="py-3 px-4">
                        <GrantStatusBadge status={g.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* TAB 6: ACTIVITY */}
      {activeTab === "activity" ? (
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
          <div className="divide-y divide-slate-100">
            {auditEvents.map((ev) => (
              <div
                key={ev.id}
                className="py-3 flex items-center justify-between gap-4 text-xs"
              >
                <div>
                  <span className="font-semibold text-slate-900">
                    {ev.action}
                  </span>{" "}
                  · <span className="text-slate-600">{ev.targetLabel}</span>
                  <div className="text-[11px] text-slate-500">
                    By {ev.actorName}
                    {ev.reason ? ` · ${ev.reason}` : ""}
                  </div>
                </div>
                <span className="text-[11px] text-slate-400">
                  {formatDateTime(ev.at)}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <ConfirmActionModal
        open={disconnectModalOpen}
        onClose={() => setDisconnectModalOpen(false)}
        onConfirm={handleDisconnect}
        title={`Disconnect ${tool.name} Integration`}
        description="Disconnecting removes the stored connector credential from the server vault and switches future provisioning to Manual Tasks."
        confirmLabel="Disconnect Integration"
        busy={isPending}
      />

      <ConfirmActionModal
        open={deleteCustomModalOpen}
        onClose={() => setDeleteCustomModalOpen(false)}
        onConfirm={handleDeleteCustomTool}
        title={`Delete Custom Tool "${tool.name}"`}
        description="This custom tool will be archived and removed from the active tools directory."
        confirmLabel="Delete Custom Tool"
        busy={isPending}
      />
    </div>
  );
}
