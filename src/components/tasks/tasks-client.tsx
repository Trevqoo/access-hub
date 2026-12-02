"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  CheckCircle2,
  CheckSquare,
  Clock,
  Lock,
  UserCheck,
} from "lucide-react";
import { reassignTaskAction, updateTaskStatusAction } from "@/app/actions";
import {
  formatDateTime,
  formatShortDate,
  fullName,
} from "@/lib/domain/helpers";
import type {
  AppUser,
  Employee,
  Task,
  TaskStatus,
  Tool,
} from "@/lib/domain/types";
import {
  TaskStatusBadge,
  ToneBadge,
  ToolMark,
  UserAvatar,
} from "@/components/ui/badges";

export function TasksClient({
  tasks,
  employees,
  tools,
  users,
  canActMap,
}: {
  tasks: Task[];
  employees: Employee[];
  tools: Tool[];
  users: AppUser[];
  canActMap: Record<string, boolean>;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [statusFilter, setStatusFilter] = useState<"OPEN" | "COMPLETED">("OPEN");
  const [notes, setNotes] = useState<Record<string, string>>({});

  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [batchTaskModal, setBatchTaskModal] = useState(false);

  const openTasks = tasks.filter(
    (t) => t.status !== "COMPLETED" && t.status !== "CANCELLED"
  );
  const completedTasks = tasks.filter(
    (t) => t.status === "COMPLETED" || t.status === "CANCELLED"
  );

  const displayed = statusFilter === "OPEN" ? openTasks : completedTasks;
  const selectableTasks = displayed.filter(
    (t) => t.status !== "COMPLETED" && (canActMap[t.id] ?? false)
  );

  function toggleSelectTask(id: string) {
    setSelectedTaskIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleSelectAllTasks() {
    if (selectedTaskIds.length === selectableTasks.length) {
      setSelectedTaskIds([]);
    } else {
      setSelectedTaskIds(selectableTasks.map((t) => t.id));
    }
  }

  function executeBatchTaskCompletion() {
    if (selectedTaskIds.length === 0) return;
    startTransition(async () => {
      let count = 0;
      for (const id of selectedTaskIds) {
        const res = await updateTaskStatusAction(id, "COMPLETED", notes[id] || "Completed in batch via Admin Queue");
        if (res.ok) count++;
      }
      toast.success(`Successfully completed ${count} manual task(s) in batch.`);
      setBatchTaskModal(false);
      setSelectedTaskIds([]);
      router.refresh();
    });
  }

  const [taskConfirmModal, setTaskConfirmModal] = useState<{
    task: Task;
    status: TaskStatus;
  } | null>(null);

  function executeConfirmedTaskStatus() {
    if (!taskConfirmModal) return;
    const { task, status } = taskConfirmModal;
    startTransition(async () => {
      const res = await updateTaskStatusAction(
        task.id,
        status,
        notes[task.id]
      );
      if (res.ok) {
        toast.success(res.message);
        setTaskConfirmModal(null);
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleStatusChange(taskId: string, newStatus: TaskStatus) {
    startTransition(async () => {
      const res = await updateTaskStatusAction(
        taskId,
        newStatus,
        notes[taskId]
      );
      if (res.ok) {
        toast.success(res.message);
        router.refresh();
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleReassign(taskId: string, newAssigneeId: string) {
    startTransition(async () => {
      const res = await reassignTaskAction(taskId, newAssigneeId);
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
            Manual Provisioning &amp; Removal Tasks
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Human-in-the-loop tasks for tools without automated APIs or when a connector falls back to manual execution.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setStatusFilter("OPEN")}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              statusFilter === "OPEN"
                ? "bg-cyan-700 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            Open Tasks ({openTasks.length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("COMPLETED")}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              statusFilter === "COMPLETED"
                ? "bg-cyan-700 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            Completed ({completedTasks.length})
          </button>
        </div>
      </div>

      {displayed.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <CheckSquare className="h-8 w-8 text-emerald-600 mx-auto" />
          <h2 className="mt-2 text-sm font-semibold text-slate-900">
            No {statusFilter.toLowerCase()} tasks
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            All manual provisioning and removal tasks are up to date.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {statusFilter === "OPEN" && selectableTasks.length > 0 ? (
            <div className="flex items-center justify-between px-4 py-2 bg-slate-100/70 border border-slate-200/80 rounded-xl text-xs font-medium text-slate-700">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={
                    selectedTaskIds.length > 0 &&
                    selectedTaskIds.length === selectableTasks.length
                  }
                  onChange={toggleSelectAllTasks}
                  className="rounded border-slate-300 text-cyan-600 focus:ring-cyan-500"
                />
                <span>
                  Select All Actionable Tasks ({selectableTasks.length})
                </span>
              </label>
              {selectedTaskIds.length > 0 && (
                <span className="text-cyan-700 font-semibold">
                  {selectedTaskIds.length} task(s) selected
                </span>
              )}
            </div>
          ) : null}

          {displayed.map((task) => {
            const emp = task.employeeId
              ? employees.find((e) => e.id === task.employeeId)
              : null;
            const tool = task.toolId
              ? tools.find((t) => t.id === task.toolId)
              : null;
            const assignee = users.find((u) => u.id === task.assigneeId);
            const canAct = Boolean(canActMap[task.id]);

            return (
              <div
                key={task.id}
                className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    {task.status !== "COMPLETED" && canAct ? (
                      <input
                        type="checkbox"
                        checked={selectedTaskIds.includes(task.id)}
                        onChange={() => toggleSelectTask(task.id)}
                        className="mt-1.5 rounded border-slate-300 text-cyan-600 focus:ring-cyan-500 cursor-pointer"
                      />
                    ) : null}
                    {tool ? (
                      <ToolMark
                        name={tool.name}
                        category={tool.category}
                        size="lg"
                      />
                    ) : (
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                        <CheckSquare className="h-5 w-5" />
                      </div>
                    )}

                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        {task.requestId ? (
                          <span className="font-mono text-xs font-semibold text-slate-500">
                            {task.requestId}
                          </span>
                        ) : null}
                        <h2 className="text-sm font-semibold text-slate-900">
                          {task.title}
                        </h2>
                        <ToneBadge
                          tone={
                            task.intent === "DEPROVISION"
                              ? "bad"
                              : task.intent === "PROVISION"
                                ? "info"
                                : "warn"
                          }
                          label={task.intent.replace("_", " ")}
                        />
                      </div>

                      <p className="mt-1 text-xs text-slate-600">
                        {task.description}
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                        {emp ? (
                          <span>
                            Employee:{" "}
                            <Link
                              href={`/employees/${emp.id}`}
                              className="font-semibold text-cyan-800 hover:underline"
                            >
                              {fullName(emp)}
                            </Link>
                          </span>
                        ) : null}
                        {tool ? (
                          <span>
                            Tool:{" "}
                            <Link
                              href={`/tools/${tool.id}`}
                              className="font-semibold text-cyan-800 hover:underline"
                            >
                              {tool.name}
                            </Link>
                          </span>
                        ) : null}
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          Due: {formatShortDate(task.dueAt)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <TaskStatusBadge status={task.status} />
                  </div>
                </div>

                {/* Assignee & Backup Reassignment + Action Buttons */}
                {task.status !== "COMPLETED" && task.status !== "CANCELLED" ? (
                  <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-slate-500 inline-flex items-center gap-1">
                        <UserCheck className="h-3.5 w-3.5" />
                        Assigned Admin:
                      </span>
                      {canAct ? (
                        <select
                          value={task.assigneeId ?? ""}
                          onChange={(e) =>
                            handleReassign(task.id, e.target.value)
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800"
                        >
                          {users
                            .filter((u) => u.status === "ACTIVE")
                            .map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name} ({u.role.replace("_", " ")})
                              </option>
                            ))}
                        </select>
                      ) : (
                        <span className="font-semibold text-slate-800">
                          {assignee?.name ?? "Tool Admin"}
                        </span>
                      )}
                    </div>

                    {canAct ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={notes[task.id] ?? ""}
                          onChange={(e) =>
                            setNotes((prev) => ({
                              ...prev,
                              [task.id]: e.target.value,
                            }))
                          }
                          placeholder="Completion note…"
                          className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                        />

                        {task.status !== "IN_PROGRESS" ? (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              handleStatusChange(task.id, "IN_PROGRESS")
                            }
                            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Start Progress
                          </button>
                        ) : null}

                        {task.status !== "BLOCKED" ? (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              handleStatusChange(task.id, "BLOCKED")
                            }
                            className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            Mark Blocked
                          </button>
                        ) : null}

                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() =>
                            setTaskConfirmModal({ task, status: "COMPLETED" })
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>
                            {task.intent === "DEPROVISION"
                              ? "Confirm Account Removed"
                              : "Complete & Activate Access"}
                          </span>
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <Lock className="h-3.5 w-3.5" />
                        <span>
                          Assigned to {assignee?.name ?? "Tool Admin"} (or Backup Admin)
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <div className="flex items-center gap-2">
                      {assignee ? (
                        <UserAvatar name={assignee.name} size="xs" />
                      ) : null}
                      <span>
                        Completed by{" "}
                        {users.find((u) => u.id === task.completedById)?.name ??
                          assignee?.name ??
                          "Admin"}
                      </span>
                    </div>
                    <span>{formatDateTime(task.completedAt)}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {/* TASK CONFIRMATION MODAL */}
      {taskConfirmModal ? (() => {
        const t = taskConfirmModal.task;
        const emp = t.employeeId ? employees.find((e) => e.id === t.employeeId) : null;
        const tool = t.toolId ? tools.find((x) => x.id === t.toolId) : null;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
            <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4 border border-slate-200">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-600 text-white">
                    <CheckCircle2 className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      Confirm Task Completion
                    </h3>
                    <p className="text-xs text-slate-500">
                      Explicit verification before marking task finished
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTaskConfirmModal(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                >
                  ✕
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-2 text-xs text-slate-800">
                <div className="font-semibold text-slate-900 border-b border-slate-200/80 pb-2">
                  {t.title}
                </div>
                {emp ? (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Employee:</span>
                    <span className="font-semibold text-slate-900">
                      {fullName(emp)} ({emp.department})
                    </span>
                  </div>
                ) : null}
                {tool ? (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Target Tool:</span>
                    <span className="font-semibold text-slate-900">{tool.name}</span>
                  </div>
                ) : null}
                <div className="flex justify-between">
                  <span className="text-slate-500">Action Intent:</span>
                  <span className="font-semibold text-slate-900">
                    {t.intent === "DEPROVISION"
                      ? "Account Removal / Offboarding"
                      : "Software Provisioning & Activation"}
                  </span>
                </div>
                <p className="pt-2 border-t border-slate-200/80 text-[11px] text-emerald-900 font-medium leading-relaxed">
                  ✓ Marking this task complete updates the employee&apos;s access status to ACTIVE (or REMOVED for offboarding) and logs the completion timestamp to the Audit Trail.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Optional Task Note / Admin Reference
                </label>
                <input
                  type="text"
                  value={notes[t.id] ?? ""}
                  onChange={(e) =>
                    setNotes((prev) => ({
                      ...prev,
                      [t.id]: e.target.value,
                    }))
                  }
                  placeholder="e.g. Account created in vendor console and welcome email sent…"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setTaskConfirmModal(null)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={executeConfirmedTaskStatus}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  {isPending ? "Completing Task…" : "Confirm & Complete Task"}
                </button>
              </div>
            </div>
          </div>
        );
      })() : null}

      {/* FLOATING BATCH TASK BAR */}
      {selectedTaskIds.length > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-slate-900 text-white rounded-2xl px-6 py-3.5 shadow-2xl flex items-center gap-6 border border-slate-700 animate-in fade-in slide-in-from-bottom-4">
          <div className="flex items-center gap-3">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-cyan-500 font-bold text-xs text-slate-950">
              {selectedTaskIds.length}
            </span>
            <span className="text-xs font-semibold tracking-wide">
              {selectedTaskIds.length} Task(s) Selected
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBatchTaskModal(true)}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-semibold text-white transition shadow-xs flex items-center gap-1.5"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Batch Mark Complete ({selectedTaskIds.length})
            </button>
            <button
              type="button"
              onClick={() => setSelectedTaskIds([])}
              className="rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-medium text-slate-300"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* BATCH TASK CONFIRMATION MODAL */}
      {batchTaskModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4 border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-semibold text-slate-900">
                Confirm Batch Task Completion
              </h3>
              <button
                type="button"
                onClick={() => setBatchTaskModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              You are marking <strong>{selectedTaskIds.length}</strong> manual provisioning/removal tasks as completed simultaneously. Employee access states will automatically be updated and logged.
            </p>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 max-h-40 overflow-y-auto text-xs space-y-1.5">
              {selectedTaskIds.map((id) => {
                const item = tasks.find((t) => t.id === id);
                const emp = item?.employeeId ? employees.find((e) => e.id === item.employeeId) : null;
                const tool = item?.toolId ? tools.find((t) => t.id === item.toolId) : null;
                if (!item) return null;
                return (
                  <div key={id} className="flex justify-between text-slate-700 py-1 border-b border-slate-200/60 last:border-0">
                    <span className="truncate pr-2">{item.title}</span>
                    <span className="font-semibold text-slate-900 shrink-0">
                      {emp ? fullName(emp) : tool?.name ?? "Admin"}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setBatchTaskModal(false)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={executeBatchTaskCompletion}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                {isPending ? "Completing Batch…" : "Confirm & Complete Selected Tasks"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
