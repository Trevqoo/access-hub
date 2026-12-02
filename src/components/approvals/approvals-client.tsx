"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  CheckCircle2,
  Lock,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { decideApprovalAction } from "@/app/actions";
import { formatDateTime, fullName } from "@/lib/domain/helpers";
import type {
  Approval,
  AppUser,
  Employee,
  Tool,
} from "@/lib/domain/types";
import {
  AccessLevelBadge,
  ToneBadge,
  ToolMark,
  UserAvatar,
} from "@/components/ui/badges";

export interface ApprovalPermissionMap {
  [approvalId: string]: {
    allowed: boolean;
    reason?: string;
  };
}

const POLICY_LABELS: Record<Approval["policy"], string> = {
  ANY_ONE: "Any Authorised Tool Approver",
  SPECIFIC: "Specific Primary Tool Admin",
  SPECIFIC_ADMIN: "Specific Primary Tool Admin",
  TWO_APPROVALS: "Two Approvers Required (4-Eyes)",
  TWO_APPROVERS: "Two Approvers Required (4-Eyes)",
  MANAGER_AND_TOOL_ADMIN: "Line Manager + Tool Admin",
  MANAGER_AND_ADMIN: "Line Manager + Tool Admin",
  GLOBAL_ADMIN_ONLY: "Global Admin Only",
};

export function ApprovalsClient({
  approvals,
  employees,
  tools,
  users,
  permissionMap,
}: {
  approvals: Approval[];
  employees: Employee[];
  tools: Tool[];
  users: AppUser[];
  permissionMap: ApprovalPermissionMap;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [filter, setFilter] = useState<"PENDING" | "DECIDED">("PENDING");
  const [comments, setComments] = useState<Record<string, string>>({});

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchModal, setBatchModal] = useState<"APPROVE" | "REJECT" | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    approval: Approval;
    decision: "APPROVE" | "REJECT";
  } | null>(null);

  const pendingApprovals = approvals.filter((a) => a.status === "PENDING");
  const decidedApprovals = approvals.filter((a) => a.status !== "PENDING");
  const displayed = filter === "PENDING" ? pendingApprovals : decidedApprovals;

  const selectablePending = displayed.filter(
    (a) => a.status === "PENDING" && (permissionMap[a.id]?.allowed ?? false)
  );

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleSelectAll() {
    if (selectedIds.length === selectablePending.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(selectablePending.map((a) => a.id));
    }
  }

  function executeConfirmedDecision() {
    if (!confirmModal) return;
    const { approval, decision } = confirmModal;
    startTransition(async () => {
      const res = await decideApprovalAction(
        approval.id,
        decision,
        comments[approval.id]
      );
      if (res.ok) {
        toast.success(res.message);
        setConfirmModal(null);
        setSelectedIds((prev) => prev.filter((id) => id !== approval.id));
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  function executeBatchDecision() {
    if (!batchModal || selectedIds.length === 0) return;
    const decision = batchModal;
    startTransition(async () => {
      let count = 0;
      for (const id of selectedIds) {
        const res = await decideApprovalAction(id, decision, comments[id] || `Batch ${decision.toLowerCase()} by admin`);
        if (res.ok) count++;
      }
      toast.success(`Successfully processed ${count} approval request(s) in batch.`);
      setBatchModal(null);
      setSelectedIds([]);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Approvals
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Review sensitive software permissions, financial tools, and role exceptions with Separation of Duties enforcement.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFilter("PENDING")}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              filter === "PENDING"
                ? "bg-cyan-700 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            Pending ({pendingApprovals.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter("DECIDED")}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              filter === "DECIDED"
                ? "bg-cyan-700 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            History ({decidedApprovals.length})
          </button>
        </div>
      </div>

      {displayed.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <ShieldCheck className="h-8 w-8 text-emerald-600 mx-auto" />
          <h2 className="mt-2 text-sm font-semibold text-slate-900">
            No {filter.toLowerCase()} approvals
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            All sensitive access requests have been reviewed.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filter === "PENDING" && selectablePending.length > 0 ? (
            <div className="flex items-center justify-between px-4 py-2 bg-slate-100/70 border border-slate-200/80 rounded-xl text-xs font-medium text-slate-700">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={
                    selectedIds.length > 0 &&
                    selectedIds.length === selectablePending.length
                  }
                  onChange={toggleSelectAll}
                  className="rounded border-slate-300 text-cyan-600 focus:ring-cyan-500"
                />
                <span>
                  Select All Actionable Requests ({selectablePending.length})
                </span>
              </label>
              {selectedIds.length > 0 && (
                <span className="text-cyan-700 font-semibold">
                  {selectedIds.length} item(s) selected
                </span>
              )}
            </div>
          ) : null}

          {displayed.map((apr) => {
            const emp = employees.find((e) => e.id === apr.employeeId);
            const tool = tools.find((t) => t.id === apr.toolId);
            const requester = users.find((u) => u.id === apr.requestedById);
            const perm = permissionMap[apr.id] ?? { allowed: false };

            if (!emp || !tool) return null;

            return (
              <div
                key={apr.id}
                className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    {apr.status === "PENDING" && perm.allowed ? (
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(apr.id)}
                        onChange={() => toggleSelect(apr.id)}
                        className="mt-1.5 rounded border-slate-300 text-cyan-600 focus:ring-cyan-500 cursor-pointer"
                      />
                    ) : null}
                    <ToolMark name={tool.name} category={tool.category} size="lg" />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-500">
                          {apr.requestId}
                        </span>
                        <Link
                          href={`/employees/${emp.id}`}
                          className="text-sm font-semibold text-slate-900 hover:text-cyan-800"
                        >
                          {fullName(emp)}
                        </Link>
                        <span className="text-slate-400">→</span>
                        <Link
                          href={`/tools/${tool.id}`}
                          className="text-sm font-semibold text-slate-900 hover:text-cyan-800"
                        >
                          {tool.name}
                        </Link>
                        <AccessLevelBadge
                          level={apr.level}
                          vendorRole={apr.vendorRole}
                          showVendorRole
                        />
                      </div>

                      <p className="mt-1 text-xs text-slate-700">
                        <strong>Reason:</strong> {apr.reason}
                      </p>

                      <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                        <span>
                          Employee: {emp.department} · {emp.jobRole}
                        </span>
                        <span>·</span>
                        <span>
                          Requested by {requester?.name ?? "System"} on{" "}
                          {formatDateTime(apr.requestedAt)}
                        </span>
                        <span>·</span>
                        <span>Policy: {POLICY_LABELS[apr.policy as keyof typeof POLICY_LABELS] ?? apr.policy}</span>
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 flex items-center gap-2">
                    {apr.status === "PENDING" ? (
                      <ToneBadge
                        tone="warn"
                        symbol="⏳"
                        label="Pending Approval"
                      />
                    ) : apr.status === "APPROVED" ? (
                      <ToneBadge tone="ok" symbol="✓" label="Approved" />
                    ) : apr.status === "REJECTED" ? (
                      <ToneBadge tone="bad" symbol="✕" label="Rejected" />
                    ) : (
                      <ToneBadge tone="off" symbol="—" label="Cancelled" />
                    )}
                  </div>
                </div>

                {/* Existing Decisions */}
                {apr.decisions.length > 0 ? (
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-1.5">
                    {apr.decisions.map((d, idx) => {
                      const by = users.find((u) => u.id === d.userId);
                      return (
                        <div
                          key={idx}
                          className="flex items-center justify-between text-xs"
                        >
                          <div className="flex items-center gap-2">
                            {by ? (
                              <UserAvatar name={by.name} size="xs" />
                            ) : null}
                            <span className="font-semibold text-slate-800">
                              {by?.name ?? d.userId}
                            </span>
                            <span className="text-slate-600">
                              ({d.decision}) — {d.comment}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-400">
                            {formatDateTime(d.at)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                {/* Decision Controls for Pending Approvals */}
                {apr.status === "PENDING" ? (
                  <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    {perm.allowed ? (
                      <>
                        <input
                          type="text"
                          value={comments[apr.id] ?? ""}
                          onChange={(e) =>
                            setComments((prev) => ({
                              ...prev,
                              [apr.id]: e.target.value,
                            }))
                          }
                          placeholder="Optional approval or rejection note for the Audit Log…"
                          className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                        />
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              setConfirmModal({ approval: apr, decision: "REJECT" })
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Reject</span>
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              setConfirmModal({ approval: apr, decision: "APPROVE" })
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Approve Access</span>
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50/70 border border-amber-200 rounded-xl px-3 py-2 w-full">
                        <Lock className="h-3.5 w-3.5 shrink-0" />
                        <span>{perm.reason}</span>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {/* CONFIRMATION MODAL */}
      {confirmModal ? (() => {
        const apr = confirmModal.approval;
        const emp = employees.find((e) => e.id === apr.employeeId);
        const tool = tools.find((t) => t.id === apr.toolId);
        const isApprove = confirmModal.decision === "APPROVE";

        if (!emp || !tool) return null;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
            <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-4 border border-slate-200">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <div
                    className={`flex h-8 w-8 items-center justify-center rounded-xl text-white ${
                      isApprove ? "bg-emerald-600" : "bg-red-600"
                    }`}
                  >
                    {isApprove ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <XCircle className="h-4 w-4" />
                    )}
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      Confirm {isApprove ? "Access Approval" : "Rejection"}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Review impact before recording your decision
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmModal(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                >
                  ✕
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-2.5 text-xs text-slate-700">
                <div className="flex justify-between">
                  <span className="text-slate-500">Employee:</span>
                  <span className="font-semibold text-slate-900">
                    {fullName(emp)} ({emp.department})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Target Software:</span>
                  <span className="font-semibold text-slate-900">{tool.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Access Level:</span>
                  <span className="font-semibold text-slate-900">
                    {apr.level} ({apr.vendorRole ?? "Standard"})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Governance Policy:</span>
                  <span className="font-semibold text-slate-900">
                    {POLICY_LABELS[apr.policy as keyof typeof POLICY_LABELS] ?? apr.policy}
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-200 text-[11px] text-slate-600 leading-relaxed">
                  {isApprove ? (
                    tool.accessMode === "AUTOMATIC" && tool.provisioning === "CONNECTOR" ? (
                      <span className="text-emerald-800 font-medium">
                        ✓ Approving will automatically execute connector provisioning via {tool.integration.method}.
                      </span>
                    ) : (
                      <span className="text-amber-800 font-medium">
                        ⏳ Approving will generate a manual provisioning task for {tool.name}&apos;s Primary Admin.
                      </span>
                    )
                  ) : (
                    <span className="text-red-800 font-medium">
                      ✕ Rejecting will cancel the request and log the decision to the Audit Trail.
                    </span>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Audit Log Comment / Rationale
                </label>
                <input
                  type="text"
                  value={comments[apr.id] ?? ""}
                  onChange={(e) =>
                    setComments((prev) => ({
                      ...prev,
                      [apr.id]: e.target.value,
                    }))
                  }
                  placeholder="Reason for this decision…"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmModal(null)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={executeConfirmedDecision}
                  className={`rounded-xl px-4 py-2 text-xs font-semibold text-white ${
                    isApprove
                      ? "bg-emerald-600 hover:bg-emerald-700"
                      : "bg-red-600 hover:bg-red-700"
                  }`}
                >
                  {isPending
                    ? "Recording Decision…"
                    : isApprove
                    ? "Confirm & Approve Access"
                    : "Confirm & Reject Access"}
                </button>
              </div>
            </div>
          </div>
        );
      })() : null}

      {/* FLOATING BATCH BAR */}
      {selectedIds.length > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-slate-900 text-white rounded-2xl px-6 py-3.5 shadow-2xl flex items-center gap-6 border border-slate-700 animate-in fade-in slide-in-from-bottom-4">
          <div className="flex items-center gap-3">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-cyan-500 font-bold text-xs text-slate-950">
              {selectedIds.length}
            </span>
            <span className="text-xs font-semibold tracking-wide">
              {selectedIds.length} Access Request(s) Selected
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBatchModal("APPROVE")}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-semibold text-white transition shadow-xs flex items-center gap-1.5"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Batch Approve ({selectedIds.length})
            </button>
            <button
              type="button"
              onClick={() => setBatchModal("REJECT")}
              className="rounded-xl bg-red-600 hover:bg-red-500 px-4 py-2 text-xs font-semibold text-white transition shadow-xs flex items-center gap-1.5"
            >
              <XCircle className="h-3.5 w-3.5" />
              Batch Reject ({selectedIds.length})
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-medium text-slate-300"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* BATCH CONFIRMATION MODAL */}
      {batchModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4 border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-semibold text-slate-900">
                Confirm Batch {batchModal === "APPROVE" ? "Approval" : "Rejection"}
              </h3>
              <button
                type="button"
                onClick={() => setBatchModal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              You are about to batch {batchModal.toLowerCase()} <strong>{selectedIds.length}</strong> access requests simultaneously. Each decision will be individually recorded with an immutable audit log entry.
            </p>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 max-h-40 overflow-y-auto text-xs space-y-1.5">
              {selectedIds.map((id) => {
                const item = approvals.find((a) => a.id === id);
                const emp = item ? employees.find((e) => e.id === item.employeeId) : null;
                const tool = item ? tools.find((t) => t.id === item.toolId) : null;
                if (!item || !emp || !tool) return null;
                return (
                  <div key={id} className="flex justify-between text-slate-700 py-1 border-b border-slate-200/60 last:border-0">
                    <span>{fullName(emp)} → {tool.name}</span>
                    <span className="font-semibold text-slate-900">{item.level}</span>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setBatchModal(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={executeBatchDecision}
                className={`rounded-xl px-4 py-2 text-xs font-semibold text-white ${
                  batchModal === "APPROVE"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-red-600 hover:bg-red-700"
                }`}
              >
                {isPending ? "Executing Batch…" : `Execute Batch ${batchModal === "APPROVE" ? "Approval" : "Rejection"}`}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
