"use client";

import React from "react";
import { TasksClient } from "@/components/tasks/tasks-client";
import { useAccessHub } from "@/lib/db/use-access-hub";
import { canActOnTask } from "@/lib/rbac/permissions";

export default function TasksPage() {
  const { db, currentUser } = useAccessHub();

  const canActMap: Record<string, boolean> = {};
  for (const task of db.tasks) {
    const tool = task.toolId
      ? db.tools.find((t) => t.id === task.toolId) ?? null
      : null;
    canActMap[task.id] = canActOnTask(currentUser, task, tool);
  }

  return (
    <TasksClient
      tasks={db.tasks}
      employees={db.employees}
      tools={db.tools}
      users={db.users}
      canActMap={canActMap}
    />
  );
}

