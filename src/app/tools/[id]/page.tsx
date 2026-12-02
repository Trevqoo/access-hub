import React from "react";
import { ToolDetailPageClient } from "@/components/tools/tool-detail-page-client";

export default async function ToolDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  return <ToolDetailPageClient initialId={id} />;
}
