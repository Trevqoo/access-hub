"use client";

import React, { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Activity,
  Cpu,
  Download,
  Filter,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { formatDateTime } from "@/lib/domain/helpers";
import type {
  AuditEvent,
  AuditResult,
  AutomationJob,
} from "@/lib/domain/types";
import { ToneBadge } from "@/components/ui/badges";

export function ActivityLogClient({
  events,
  jobs,
}: {
  events: AuditEvent[];
  jobs: AutomationJob[];
}) {
  const [viewMode, setViewMode] = useState<"AUDIT" | "JOBS">("AUDIT");

  // Filters (Section 49)
  const [search, setSearch] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState("ALL");
  const [toolFilter, setToolFilter] = useState("ALL");
  const [actorFilter, setActorFilter] = useState("ALL");
  const [actionFilter, setActionFilter] = useState("ALL");
  const [resultFilter, setResultFilter] = useState<"ALL" | AuditResult>("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateUntil, setDateUntil] = useState("");

  const [selectedEvent, setSelectedEvent] = useState<AuditEvent | null>(
    events[0] ?? null
  );

  const distinctEmployees = useMemo(() => {
    const map = new Map<string, string>();
    for (const ev of events) {
      if (ev.targetType === "EMPLOYEE" && ev.targetId) {
        map.set(ev.targetId, ev.targetLabel);
      }
    }
    return Array.from(map.entries());
  }, [events]);

  const distinctTools = useMemo(() => {
    const set = new Set<string>();
    for (const ev of events) {
      if (ev.toolName) set.add(ev.toolName);
    }
    return Array.from(set).sort();
  }, [events]);

  const distinctActors = useMemo(() => {
    const set = new Set<string>();
    for (const ev of events) set.add(ev.actorName);
    return Array.from(set).sort();
  }, [events]);

  const distinctActions = useMemo(() => {
    const set = new Set<string>();
    for (const ev of events) set.add(ev.action);
    return Array.from(set).sort();
  }, [events]);

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (employeeFilter !== "ALL" && ev.targetId !== employeeFilter)
        return false;
      if (toolFilter !== "ALL" && ev.toolName !== toolFilter) return false;
      if (actorFilter !== "ALL" && ev.actorName !== actorFilter) return false;
      if (actionFilter !== "ALL" && ev.action !== actionFilter) return false;
      if (resultFilter !== "ALL" && ev.result !== resultFilter) return false;

      const day = ev.at.slice(0, 10);
      if (dateFrom && day < dateFrom) return false;
      if (dateUntil && day > dateUntil) return false;

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const match =
          ev.action.toLowerCase().includes(q) ||
          ev.targetLabel.toLowerCase().includes(q) ||
          ev.actorName.toLowerCase().includes(q) ||
          (ev.toolName?.toLowerCase().includes(q) ?? false) ||
          (ev.reason?.toLowerCase().includes(q) ?? false) ||
          (ev.details.requestId?.toLowerCase().includes(q) ?? false);
        if (!match) return false;
      }
      return true;
    });
  }, [
    events,
    employeeFilter,
    toolFilter,
    actorFilter,
    actionFilter,
    resultFilter,
    dateFrom,
    dateUntil,
    search,
  ]);

  function exportCSV() {
    const headers = ["Timestamp", "Actor Name", "Actor Role", "Action", "Target", "Tool", "Result", "Reason", "Request ID"];
    const rows = filteredEvents.map((e) => [
      `"${e.at}"`,
      `"${e.actorName.replace(/"/g, '""')}"`,
      `"${e.actorRole}"`,
      `"${e.action.replace(/"/g, '""')}"`,
      `"${e.targetLabel.replace(/"/g, '""')}"`,
      `"${(e.toolName || "").replace(/"/g, '""')}"`,
      `"${e.result}"`,
      `"${(e.reason || "").replace(/"/g, '""')}"`,
      `"${e.details.requestId || ""}"`,
    ]);
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `access-hub-audit-log-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success(`Exported ${filteredEvents.length} audit event(s) to CSV file.`);
  }

  function exportJSON() {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(filteredEvents, null, 2));
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `access-hub-audit-log-${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    toast.success(`Exported ${filteredEvents.length} audit event(s) to JSON report.`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Activity &amp; Audit Log
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Complete, tamper-evident history of who did what, when, and why across employees, tools, approvals, and connectors.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportCSV}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs transition"
          >
            <Download className="h-3.5 w-3.5 text-emerald-600" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={exportJSON}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs transition"
          >
            <Download className="h-3.5 w-3.5 text-cyan-600" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("AUDIT")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              viewMode === "AUDIT"
                ? "bg-cyan-700 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            <span>Audit Events ({events.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("JOBS")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              viewMode === "JOBS"
                ? "bg-cyan-700 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Cpu className="h-3.5 w-3.5" />
            <span>Automation Jobs ({jobs.length})</span>
          </button>
        </div>
      </div>

      {viewMode === "AUDIT" ? (
        <>
          {/* FILTERS BAR */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Filter className="h-3.5 w-3.5" />
                <span>Filters:</span>
              </div>

              <select
                value={employeeFilter}
                onChange={(e) => setEmployeeFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="ALL">All Employees</option>
                {distinctEmployees.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>

              <select
                value={toolFilter}
                onChange={(e) => setToolFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="ALL">All Tools</option>
                {distinctTools.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <select
                value={actorFilter}
                onChange={(e) => setActorFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="ALL">All Actors</option>
                {distinctActors.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>

              <select
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="ALL">All Actions</option>
                {distinctActions.map((act) => (
                  <option key={act} value={act}>
                    {act}
                  </option>
                ))}
              </select>

              <select
                value={resultFilter}
                onChange={(e) =>
                  setResultFilter(e.target.value as "ALL" | AuditResult)
                }
                className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="ALL">All Results</option>
                <option value="SUCCESS">✓ Success</option>
                <option value="FAILURE">✕ Failure</option>
                <option value="PENDING">⏳ Pending</option>
                <option value="INFO">• Info</option>
              </select>

              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <span>From</span>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50/70 px-2 py-1 text-xs"
                />
                <span>To</span>
                <input
                  type="date"
                  value={dateUntil}
                  onChange={(e) => setDateUntil(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50/70 px-2 py-1 text-xs"
                />
              </div>

              <div className="relative ml-auto w-full sm:w-64">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search audit events…"
                  className="w-full rounded-xl border border-slate-200 pl-8 pr-3 py-1.5 text-xs"
                />
              </div>
            </div>
          </div>

          {/* AUDIT TABLE + EVENT DETAIL INSPECTOR */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 rounded-2xl border border-slate-200/90 bg-white shadow-2xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4">Timestamp</th>
                      <th className="py-3 px-4">Actor</th>
                      <th className="py-3 px-4">Action</th>
                      <th className="py-3 px-4">Target &amp; Tool</th>
                      <th className="py-3 px-4">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredEvents.map((ev) => {
                      const active = selectedEvent?.id === ev.id;
                      return (
                        <tr
                          key={ev.id}
                          onClick={() => setSelectedEvent(ev)}
                          className={`cursor-pointer transition ${
                            active
                              ? "bg-cyan-50/80"
                              : "hover:bg-slate-50/80"
                          }`}
                        >
                          <td className="py-3 px-4 whitespace-nowrap text-slate-500 font-mono text-[11px]">
                            {formatDateTime(ev.at)}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">
                              {ev.actorName}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {ev.actorRole.replace("_", " ")}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-900">
                            {ev.action}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-800">
                              {ev.targetLabel}
                            </div>
                            {ev.toolName ? (
                              <div className="text-[11px] text-cyan-800">
                                Tool: {ev.toolName}
                              </div>
                            ) : null}
                          </td>
                          <td className="py-3 px-4">
                            <ToneBadge
                              tone={
                                ev.result === "SUCCESS"
                                  ? "ok"
                                  : ev.result === "FAILURE"
                                    ? "bad"
                                    : ev.result === "PENDING"
                                      ? "warn"
                                      : "info"
                              }
                              symbol={
                                ev.result === "SUCCESS"
                                  ? "✓"
                                  : ev.result === "FAILURE"
                                    ? "✕"
                                    : ev.result === "PENDING"
                                      ? "⏳"
                                      : "•"
                              }
                              label={ev.result}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* RIGHT EVENT DETAIL DRAWER (Section 49) */}
            <div className="lg:col-span-4">
              {selectedEvent ? (
                <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-4 sticky top-24">
                  <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                    <div>
                      <span className="text-[11px] font-mono text-slate-400">
                        Event ID: {selectedEvent.id}
                      </span>
                      <h2 className="text-sm font-semibold text-slate-900 mt-0.5">
                        {selectedEvent.action}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedEvent(null)}
                      className="text-slate-400 hover:text-slate-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="space-y-2.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Timestamp</span>
                      <span className="font-medium text-slate-900">
                        {formatDateTime(selectedEvent.at)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Actor</span>
                      <span className="font-medium text-slate-900">
                        {selectedEvent.actorName} ({selectedEvent.actorRole})
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Target</span>
                      <span className="font-medium text-slate-900">
                        {selectedEvent.targetLabel} ({selectedEvent.targetType})
                      </span>
                    </div>
                    {selectedEvent.toolName ? (
                      <div className="flex justify-between">
                        <span className="text-slate-500">SaaS Tool</span>
                        <span className="font-medium text-cyan-800">
                          {selectedEvent.toolName}
                        </span>
                      </div>
                    ) : null}
                    {selectedEvent.reason ? (
                      <div className="pt-2 border-t border-slate-100">
                        <span className="text-slate-500 block mb-0.5">Reason</span>
                        <p className="font-medium text-slate-800">
                          {selectedEvent.reason}
                        </p>
                      </div>
                    ) : null}

                    <div className="pt-2 border-t border-slate-100 space-y-2">
                      <div>
                        <span className="text-slate-500 block">
                          Previous Value
                        </span>
                        <div className="mt-0.5 rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] text-slate-700">
                          {selectedEvent.details.previousValue ?? "—"}
                        </div>
                      </div>

                      <div>
                        <span className="text-slate-500 block">New Value</span>
                        <div className="mt-0.5 rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] text-slate-900">
                          {selectedEvent.details.newValue ?? "—"}
                        </div>
                      </div>

                      <div className="flex justify-between">
                        <span className="text-slate-500">Approved By</span>
                        <span className="font-medium text-slate-900">
                          {selectedEvent.details.approvedBy ?? "Policy / Automated"}
                        </span>
                      </div>

                      <div className="flex justify-between">
                        <span className="text-slate-500">Request ID</span>
                        <span className="font-mono text-slate-800">
                          {selectedEvent.details.requestId ?? "—"}
                        </span>
                      </div>

                      <div>
                        <span className="text-slate-500 block">
                          Execution Result
                        </span>
                        <div className="mt-0.5 rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-[11px] text-slate-800">
                          {selectedEvent.details.executionResult ??
                            selectedEvent.result}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-2.5 flex items-center gap-2 text-[11px] text-emerald-900">
                    <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" />
                    <span>
                      Secret Scrubbing Active: Raw API tokens &amp; OAuth secrets are never written to audit records.
                    </span>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </>
      ) : (
        /* AUTOMATION JOBS TABLE (Section 47 & 48) */
        <div className="rounded-2xl border border-slate-200/90 bg-white shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Request ID</th>
                  <th className="py-3 px-4">Operation</th>
                  <th className="py-3 px-4">Attempt</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Result / Error Message</th>
                  <th className="py-3 px-4">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {jobs.map((job) => (
                  <tr key={job.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-slate-600">
                      {job.requestId}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {job.operation} ({job.toolId})
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      #{job.attempts}
                    </td>
                    <td className="py-3 px-4">
                      <ToneBadge
                        tone={
                          job.status === "SUCCEEDED"
                            ? "ok"
                            : job.status === "FAILED"
                              ? "bad"
                              : "warn"
                        }
                        label={job.status}
                      />
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {job.error?.message ?? job.result ?? "Scheduled"}
                    </td>
                    <td className="py-3 px-4 text-slate-500">
                      {formatDateTime(job.startedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
