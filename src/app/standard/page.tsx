"use client";

import React from "react";
import { PrintStandardButton } from "@/components/standard/print-button";
import { useAccessHub } from "@/lib/db/use-access-hub";
import { ToneBadge } from "@/components/ui/badges";
import { BrandMark } from "@/components/ui/brand-mark";

export default function AccessLifecycleStandardPage() {
  const { db, workspace } = useAccessHub();
  const activeTools = db.tools.filter((t) => !t.archived);
  const primaryOwner =
    db.users.find((u) => u.isPrimaryGlobalAdmin) ?? db.users[0];

  return (
    <div className="space-y-6">
      <div className="no-print flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {workspace.name} Access Lifecycle Standard
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Printable one-page internal governance policy for P&amp;C, Managers, Tool Admins, and Auditors.
          </p>
        </div>
        <PrintStandardButton />
      </div>

      {/* PRINTABLE ONE-PAGE SHEET */}
      <article className="print-sheet rounded-2xl border border-slate-200 bg-white p-8 shadow-2xs space-y-6">
        <header className="flex items-start justify-between border-b border-slate-200 pb-5">
          <div className="flex items-center gap-3.5">
            <BrandMark
              logoUrl={workspace.logoUrl}
              companyName={workspace.name}
              size="lg"
            />
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {workspace.name} — Employee Software Access Lifecycle Standard
              </h2>
              <p className="text-xs text-slate-500">
                Internal Security &amp; People Operations Standard · Owner:{" "}
                {primaryOwner ? `${primaryOwner.name} (${primaryOwner.title || "Global Admin"})` : "Global Admin"}
              </p>
            </div>
          </div>
          <ToneBadge tone="ok" symbol="✓" label="Active Standard" />
        </header>

        {/* 1. FUNDAMENTAL PRINCIPLE */}
        <section className="rounded-xl border border-cyan-200 bg-cyan-50/50 p-4">
          <div className="text-xs font-bold uppercase tracking-wider text-cyan-900">
            1. Fundamental Principle
          </div>
          <p className="mt-1 text-xs text-slate-800 leading-relaxed">
            <strong>P&amp;C manages People; Connectors and Tool Admins manage Systems.</strong>{" "}
            Every employee follows a single standardized journey:{" "}
            <span className="font-mono font-semibold text-cyan-950">
              PERSON → ROLE → RECOMMENDED ACCESS → REVIEW → PROVISION → COMPLETE
            </span>
            . Standardized access levels (<em>No Access, View Only, Standard, Elevated, Admin</em>) map deterministically to vendor-specific roles.
          </p>
        </section>

        {/* 2. THREE LIFECYCLE WORKFLOWS */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl border border-slate-200 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">
                JOINER (Onboarding)
              </span>
              <ToneBadge tone="ok" symbol="1" label="Pre-Day 1 + Day 7" />
            </div>
            <ul className="text-xs text-slate-600 space-y-1 list-disc list-inside">
              <li>Assigned `All Employees` + Department/Role Access Profile.</li>
              <li>Automatic tools provision immediately or on Start Date.</li>
              <li>Sensitive tools (e.g. Stripe) route to Approvals queue.</li>
              <li>Manual tools (e.g. DATEV) generate tracked Tool Admin tasks.</li>
              <li>Mandatory <strong>Day 7 Review</strong> verifies 100% readiness.</li>
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">
                MOVER (Role Change)
              </span>
              <ToneBadge tone="info" symbol="2" label="Diff + Exceptions" />
            </div>
            <ul className="text-xs text-slate-600 space-y-1 list-disc list-inside">
              <li>Calculates exact delta between old and new Access Profiles.</li>
              <li>Adds new role tools and revokes obsolete role permissions.</li>
              <li>Forces explicit <strong>Keep vs Revoke</strong> review on all historical exceptions.</li>
              <li>Replacement hires inherit only the clean role baseline, never personal exceptions.</li>
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">
                LEAVER (Offboarding)
              </span>
              <ToneBadge tone="bad" symbol="3" label="Zero Active Accounts" />
            </div>
            <ul className="text-xs text-slate-600 space-y-1 list-disc list-inside">
              <li>Supports immediate revocation or scheduled last-day cutoff.</li>
              <li>Transfers Drive/Notion/HubSpot/Linear ownership to manager.</li>
              <li>Cancels pending approvals and creates manual removal tasks.</li>
              <li>Preserves read-only <strong>Former Employee</strong> audit archive.</li>
            </ul>
          </div>
        </section>

        {/* 3. CONFIGURED TOOL GOVERNANCE SNAPSHOT */}
        <section>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
            3. Configured SaaS Tool Provisioning Matrix ({activeTools.length} Core Tools)
          </h3>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-2 px-3">Tool</th>
                  <th className="py-2 px-3">Category</th>
                  <th className="py-2 px-3">Access Mode</th>
                  <th className="py-2 px-3">Connection</th>
                  <th className="py-2 px-3">Approval Policy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeTools.map((t) => (
                  <tr key={t.id}>
                    <td className="py-1.5 px-3 font-semibold text-slate-900">
                      {t.name}
                    </td>
                    <td className="py-1.5 px-3 text-slate-600">{t.category}</td>
                    <td className="py-1.5 px-3 text-slate-700">
                      {t.accessMode.replace("_", " ")}
                    </td>
                    <td className="py-1.5 px-3 font-mono text-[11px] text-slate-600">
                      {t.integration.method}
                    </td>
                    <td className="py-1.5 px-3 text-slate-600">
                      {t.approvalPolicy.replace("_", " ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 4. RBAC & AUDITABILITY */}
        <footer className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>
            <strong>RBAC Roles:</strong> Global Admin · P&amp;C / HR Admin · Tool Admin · Manager · Viewer / Auditor
          </span>
          <span>
            <strong>Security Guarantee:</strong> Separation of Duties enforced · Connector secrets stored server-side only (never in Audit Log)
          </span>
        </footer>
      </article>
    </div>
  );
}
