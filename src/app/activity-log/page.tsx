"use client";

import React from "react";
import { ActivityLogClient } from "@/components/audit/activity-log-client";
import { useAccessHub } from "@/lib/db/use-access-hub";

export default function ActivityLogPage() {
  const { db } = useAccessHub();

  return <ActivityLogClient events={db.audit} jobs={db.jobs} />;
}

