"use client";

import React, { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  Layers,
  Plus,
  Users,
  X,
} from "lucide-react";
import {
  createAccessProfileAction,
  updateAccessProfileAction,
} from "@/app/actions";
import { ACCESS_LEVEL_INFO, formatShortDate } from "@/lib/domain/helpers";
import type {
  AccessLevel,
  AccessProfile,
  Department,
  Employee,
  ProfileEntry,
  Tool,
} from "@/lib/domain/types";
import {
  AccessLevelBadge,
  ToneBadge,
  ToolMark,
} from "@/components/ui/badges";

const DEPARTMENTS: Department[] = [
  "Sales",
  "Customer Success",
  "Finance",
  "Engineering",
  "Product & Design",
  "People & Culture",
  "Marketing",
  "Operations",
];

export function AccessProfilesClient({
  profiles,
  tools,
  employees,
  canManage,
  initialProfileId,
}: {
  profiles: AccessProfile[];
  tools: Tool[];
  employees: Employee[];
  canManage: boolean;
  initialProfileId?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [selectedId, setSelectedId] = useState<string>(
    initialProfileId ?? profiles[0]?.id ?? "prof-sales-ae"
  );

  const selectedProfile = useMemo(
    () => profiles.find((p) => p.id === selectedId) ?? profiles[0],
    [profiles, selectedId]
  );

  // Edit state for selected profile
  const [editName, setEditName] = useState<string>(
    selectedProfile?.name ?? ""
  );
  const [editDesc, setEditDesc] = useState<string>(
    selectedProfile?.description ?? ""
  );
  const [editEntries, setEditEntries] = useState<ProfileEntry[]>(
    selectedProfile?.entries ?? []
  );

  // Review Changes confirmation modal (Section 16)
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [applyToExisting, setApplyToExisting] = useState(false);

  // Create Profile modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDept, setNewDept] = useState<Department>("Sales");
  const [newRole, setNewRole] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const newEntries: ProfileEntry[] = [
    { toolId: "hubspot", level: "STANDARD", vendorRole: "Sales Representative" },
  ];

  function selectProfile(p: AccessProfile) {
    setSelectedId(p.id);
    setEditName(p.name);
    setEditDesc(p.description);
    setEditEntries(p.entries);
  }

  // Count employees matching each profile
  const affectedCountByProfile = useMemo(() => {
    const map = new Map<string, number>();
    const activeEmps = employees.filter(
      (e) => e.status === "ACTIVE" || e.status === "UPCOMING"
    );
    for (const p of profiles) {
      if (p.department === null) {
        map.set(p.id, activeEmps.length);
      } else {
        const count = activeEmps.filter(
          (e) =>
            e.profileId === p.id ||
            (e.department === p.department &&
              (p.jobRole === null || e.jobRole === p.jobRole))
        ).length;
        map.set(p.id, count);
      }
    }
    return map;
  }, [profiles, employees]);

  function updateEntryLevel(toolId: string, level: AccessLevel) {
    const tool = tools.find((t) => t.id === toolId);
    setEditEntries((prev) => {
      if (level === "NO_ACCESS") {
        return prev.filter((e) => e.toolId !== toolId);
      }
      const existing = prev.find((e) => e.toolId === toolId);
      if (existing) {
        return prev.map((e) =>
          e.toolId === toolId
            ? {
                ...e,
                level,
                vendorRole: tool?.vendorRoleMap[level] ?? e.vendorRole,
              }
            : e
        );
      }
      return [
        ...prev,
        {
          toolId,
          level,
          vendorRole: tool?.vendorRoleMap[level] ?? "Member",
        },
      ];
    });
  }

  function handleConfirmProfileSave() {
    if (!selectedProfile) return;
    startTransition(async () => {
      const res = await updateAccessProfileAction({
        profileId: selectedProfile.id,
        name: editName,
        description: editDesc,
        entries: editEntries,
        applyToExistingEmployees: applyToExisting,
      });
      if (res.ok) {
        toast.success(res.message);
        setReviewModalOpen(false);
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleCreateProfile(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createAccessProfileAction({
        name: newName,
        department: newDept,
        jobRole: newRole.trim() || null,
        description: newDesc,
        entries: newEntries,
      });
      if (res.ok) {
        toast.success(res.message);
        setCreateOpen(false);
        setNewName("");
        setNewRole("");
        setNewDesc("");
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  const affectedCount = selectedProfile
    ? affectedCountByProfile.get(selectedProfile.id) ?? 0
    : 0;

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Access Profiles
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Role-based access templates that automatically recommend the right tools for Joiners and Movers.
          </p>
        </div>

        {canManage ? (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-cyan-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-cyan-800 transition"
          >
            <Plus className="h-4 w-4" />
            <span>Create Access Profile</span>
          </button>
        ) : null}
      </div>

      {/* MAIN GRID: PROFILE LIST (LEFT) + EDITOR (RIGHT) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* LEFT LIST */}
        <div className="lg:col-span-4 space-y-2.5">
          {profiles.map((p) => {
            const active = p.id === selectedProfile?.id;
            const count = affectedCountByProfile.get(p.id) ?? 0;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => selectProfile(p)}
                className={`w-full rounded-2xl border p-4 text-left transition ${
                  active
                    ? "border-cyan-600 bg-cyan-50/60 shadow-2xs"
                    : "border-slate-200/90 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {p.name}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {p.department
                        ? `${p.department}${p.jobRole ? ` · ${p.jobRole}` : ""}`
                        : "Baseline · Every Employee"}
                    </div>
                  </div>
                  <ToneBadge tone="brand" label={`v${p.version}`} />
                </div>

                <div className="mt-3 flex items-center justify-between text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <Layers className="h-3.5 w-3.5 text-slate-400" />
                    {p.entries.length} tools
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-slate-400" />
                    {count} employee{count === 1 ? "" : "s"}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* RIGHT PROFILE INSPECTOR & EDITOR */}
        {selectedProfile ? (
          <div className="lg:col-span-8 space-y-4">
            {/* Safeguard Warning Banner (Section 16) */}
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-950">
                  <strong>Updating this profile may affect {affectedCount} employees.</strong>{" "}
                  Existing employees are never silently altered. Clicking{" "}
                  <em>Review Changes</em> lets you choose whether to apply updates only to future joiners or reconcile existing employees.
                </div>
              </div>
              <ToneBadge
                tone="warn"
                symbol="⚠"
                label={`${affectedCount} employees`}
              />
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div className="flex-1 space-y-2">
                  <input
                    type="text"
                    disabled={!canManage}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full text-lg font-semibold text-slate-900 border-b border-transparent focus:border-cyan-700 focus:outline-none"
                  />
                  <input
                    type="text"
                    disabled={!canManage}
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    className="w-full text-xs text-slate-600 border-b border-transparent focus:border-cyan-700 focus:outline-none"
                  />
                </div>
                <div className="text-right text-xs text-slate-500 shrink-0">
                  <div>Version v{selectedProfile.version}</div>
                  <div>
                    Reviewed {formatShortDate(selectedProfile.lastReviewedAt)}
                  </div>
                </div>
              </div>

              {/* Tool Matrix inside Profile */}
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Standard Software Access Included in Profile ({editEntries.length})
                </div>

                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {tools.map((tool) => {
                    const entry = editEntries.find((e) => e.toolId === tool.id);
                    const currentLevel: AccessLevel =
                      entry?.level ?? "NO_ACCESS";

                    return (
                      <div
                        key={tool.id}
                        className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3">
                          <ToolMark
                            name={tool.name}
                            category={tool.category}
                            size="sm"
                          />
                          <div>
                            <div className="text-xs font-semibold text-slate-900">
                              {tool.name}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {tool.category} · {tool.accessMode.replace("_", " ")}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5">
                          <AccessLevelBadge
                            level={currentLevel}
                            vendorRole={entry?.vendorRole}
                            showVendorRole
                          />
                          {canManage ? (
                            <select
                              value={currentLevel}
                              onChange={(e) =>
                                updateEntryLevel(
                                  tool.id,
                                  e.target.value as AccessLevel
                                )
                              }
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
                            >
                              {(
                                [
                                  "NO_ACCESS",
                                  "VIEW_ONLY",
                                  "STANDARD",
                                  "ELEVATED",
                                  "ADMIN",
                                ] as AccessLevel[]
                              ).map((lvl) => (
                                <option key={lvl} value={lvl}>
                                  {ACCESS_LEVEL_INFO[lvl].label}
                                </option>
                              ))}
                            </select>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {canManage ? (
                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => selectProfile(selectedProfile)}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Discard Edits
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-800"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Review Changes</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {/* REVIEW CHANGES MODAL (Section 16) */}
      {reviewModalOpen && selectedProfile ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Review Access Profile Changes — {editName}
              </h3>
              <button
                type="button"
                onClick={() => setReviewModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
              Updating this profile may affect <strong>{affectedCount} employees</strong>{" "}
              currently assigned to {editName}.
            </div>

            <div className="space-y-2 text-xs">
              <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-3 cursor-pointer">
                <input
                  type="radio"
                  checked={!applyToExisting}
                  onChange={() => setApplyToExisting(false)}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-semibold text-slate-900">
                    Apply to future Joiners &amp; Role Changes only (Recommended)
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    Increments profile to v{selectedProfile.version + 1} without altering existing employee accounts.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-3 cursor-pointer">
                <input
                  type="radio"
                  checked={applyToExisting}
                  onChange={() => setApplyToExisting(true)}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-semibold text-slate-900">
                    Save &amp; Reconcile {affectedCount} Existing Employees Now
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    Provisions any newly added tools across the {affectedCount} matching employees.
                  </div>
                </div>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setReviewModalOpen(false)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleConfirmProfileSave}
                className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-800"
              >
                {isPending ? "Saving…" : "Confirm & Save Profile"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* CREATE NEW PROFILE MODAL */}
      {createOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4"
        >
          <form
            onSubmit={handleCreateProfile}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Create Access Profile
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Profile Name *
              </label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Sales — Sales Development Representative"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Department *
                </label>
                <select
                  value={newDept}
                  onChange={(e) => setNewDept(e.target.value as Department)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Job Role
                </label>
                <input
                  type="text"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  placeholder="e.g. Sales Development Representative"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Description *
              </label>
              <textarea
                rows={2}
                required
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Standard software bundle for this role…"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isPending || newName.trim().length < 3}
                className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-40"
              >
                Create Profile
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
