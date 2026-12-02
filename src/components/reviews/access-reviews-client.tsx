"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  CheckCircle2,
  ClipboardCheck,
  Plus,
  XCircle,
} from "lucide-react";
import {
  decideReviewItemAction,
  startReviewCampaignAction,
} from "@/app/actions";
import { formatShortDate } from "@/lib/domain/helpers";
import type {
  AppUser,
  ReviewCampaign,
  ReviewDecision,
  ReviewType,
  Tool,
} from "@/lib/domain/types";
import { ToneBadge, ToolMark } from "@/components/ui/badges";

const REVIEW_TYPES: Array<{ type: ReviewType; label: string; description: string }> = [
  {
    type: "QUARTERLY_ACCESS",
    label: "Quarterly Sensitive & Elevated Access Review",
    description: "Inspects all active Admin and Elevated grants across configured tools.",
  },
  {
    type: "TOOL_OWNERSHIP",
    label: "Tool Ownership & Backup Admin Review",
    description: "Verifies Primary Tool Admin, Backup Admins, and Approvers for every SaaS tool.",
  },
  {
    type: "INACTIVE_LICENCE",
    label: "Inactive Licence Review (>30 Days)",
    description: "Identifies paid tool seats without activity in the past 30 days.",
  },
  {
    type: "FORMER_EMPLOYEE_ACCOUNTS",
    label: "Former Employee Account Check",
    description: "Verifies that all departed employees have 0 active SaaS accounts.",
  },
  {
    type: "ACCESS_EXCEPTIONS",
    label: "Active Access Exceptions & Temporary Grants",
    description: "Audits personal and time-bounded access exceptions.",
  },
  {
    type: "RECONCILIATION",
    label: "Employee vs Active Account Reconciliation",
    description: "Reconciles active employee roster against assigned tool accounts.",
  },
  {
    type: "INTEGRATION_HEALTH",
    label: "Integration & Connector Health Review",
    description: "Audits connector authentication state and expired credentials.",
  },
  {
    type: "ACCESS_PROFILES",
    label: "Access Profile Standardisation Review",
    description: "Reviews role-based Access Profile templates and versions.",
  },
];

export function AccessReviewsClient({
  campaigns,
  tools,
  users,
  canRunReview,
}: {
  campaigns: ReviewCampaign[];
  tools: Tool[];
  users: AppUser[];
  canRunReview: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>(
    campaigns[0]?.id ?? ""
  );
  const [newReviewType, setNewReviewType] =
    useState<ReviewType>("QUARTERLY_ACCESS");

  const activeCampaign =
    campaigns.find((c) => c.id === selectedCampaignId) ?? campaigns[0] ?? null;

  function handleLaunchCampaign() {
    startTransition(async () => {
      const res = await startReviewCampaignAction(newReviewType);
      if (res.ok) {
        toast.success(res.message);
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleDecideItem(
    campaignId: string,
    itemId: string,
    decision: ReviewDecision
  ) {
    startTransition(async () => {
      const res = await decideReviewItemAction(campaignId, itemId, decision);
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
      {/* HEADER */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Access Reviews &amp; Governance
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Periodic recertification of sensitive access, tool ownership, inactive seats, and former employee accounts.
          </p>
        </div>

        {canRunReview ? (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={newReviewType}
              onChange={(e) => setNewReviewType(e.target.value as ReviewType)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
            >
              {REVIEW_TYPES.map((rt) => (
                <option key={rt.type} value={rt.type}>
                  {rt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={isPending}
              onClick={handleLaunchCampaign}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Start Review Campaign</span>
            </button>
          </div>
        ) : null}
      </div>

      {/* CAMPAIGNS GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-2.5">
          {campaigns.map((camp) => {
            const isSelected = activeCampaign?.id === camp.id;
            const decidedCount = camp.items.filter(
              (i) => i.decision !== null
            ).length;
            return (
              <button
                key={camp.id}
                type="button"
                onClick={() => setSelectedCampaignId(camp.id)}
                className={`w-full rounded-2xl border p-4 text-left transition ${
                  isSelected
                    ? "border-cyan-600 bg-cyan-50/60 shadow-2xs"
                    : "border-slate-200/90 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="text-sm font-semibold text-slate-900">
                    {camp.title}
                  </div>
                  <ToneBadge
                    tone={camp.status === "COMPLETED" ? "ok" : "info"}
                    symbol={camp.status === "COMPLETED" ? "✓" : "⏳"}
                    label={camp.status}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                  <span>
                    Progress: {decidedCount}/{camp.items.length} decided
                  </span>
                  <span>Due {formatShortDate(camp.dueAt)}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* ACTIVE CAMPAIGN ITEMS */}
        <div className="lg:col-span-8">
          {activeCampaign ? (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    {activeCampaign.title}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Created {formatShortDate(activeCampaign.createdAt)} · Due{" "}
                    {formatShortDate(activeCampaign.dueAt)}
                  </p>
                </div>
                <ClipboardCheck className="h-5 w-5 text-cyan-700" />
              </div>

              <div className="divide-y divide-slate-100">
                {activeCampaign.items.map((item) => (
                  <div
                    key={item.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-900">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {item.detail}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.decision ? (
                        <ToneBadge
                          tone={item.decision === "REVOKE" ? "bad" : "ok"}
                          symbol={item.decision === "REVOKE" ? "✕" : "✓"}
                          label={item.decision}
                        />
                      ) : canRunReview ? (
                        <>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              handleDecideItem(
                                activeCampaign.id,
                                item.id,
                                "KEEP"
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Keep</span>
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              handleDecideItem(
                                activeCampaign.id,
                                item.id,
                                "REVOKE"
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Revoke</span>
                          </button>
                        </>
                      ) : (
                        <ToneBadge tone="warn" symbol="⏳" label="Pending" />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* TOOL OWNERSHIP & REVIEW SCHEDULE TABLE (Section 43 & 50) */}
      <div className="rounded-2xl border border-slate-200/90 bg-white shadow-2xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="text-sm font-semibold text-slate-900">
            SaaS Tool Ownership &amp; Review Schedule
          </h2>
          <p className="text-xs text-slate-500">
            Every configured tool has a Primary Admin, Backup Admin failover, and scheduled review cadence.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">SaaS Tool</th>
                <th className="py-3 px-4">Primary Admin</th>
                <th className="py-3 px-4">Backup Admin(s)</th>
                <th className="py-3 px-4">Last Reviewed</th>
                <th className="py-3 px-4">Next Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {tools.map((tool) => {
                const primary = users.find((u) => u.id === tool.primaryAdminId);
                const backups = tool.backupAdminIds
                  .map((id) => users.find((u) => u.id === id)?.name)
                  .filter(Boolean)
                  .join(", ");
                return (
                  <tr key={tool.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <ToolMark
                          name={tool.name}
                          category={tool.category}
                          size="sm"
                        />
                        <span className="font-semibold text-slate-900">
                          {tool.name}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800">
                      {primary?.name ?? "Unassigned"}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {backups || "—"}
                    </td>
                    <td className="py-3 px-4 text-slate-500">
                      {formatShortDate(tool.lastReviewedAt)}
                    </td>
                    <td className="py-3 px-4">
                      <ToneBadge
                        tone="info"
                        symbol="🗓"
                        label={formatShortDate(tool.nextReviewAt)}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
