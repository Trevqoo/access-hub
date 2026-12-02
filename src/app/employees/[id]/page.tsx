import React from "react";
import { EmployeeDetailPageClient } from "@/components/employees/employee-detail-page-client";

export default async function EmployeeDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  return <EmployeeDetailPageClient initialId={id} />;
}
