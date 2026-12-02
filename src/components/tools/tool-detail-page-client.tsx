"use client";

import React, { Suspense } from "react";
import Link from "next/link";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import { ToolDetailClient } from "@/components/tools/tool-detail-client";
import {
  buildIntegrationGuide,
  getCatalogueEntry,
  type ConnectionMethod,
} from "@/lib/catalogue";
import { getConnector } from "@/lib/connectors";
import { useAccessHub } from "@/lib/db/use-access-hub";
import {
  canConfigureToolSettings,
  canDeleteCustomTool,
  canRotateOrDisconnectSecrets,
  canTestOrReconnectIntegration,
} from "@/lib/rbac/permissions";

function ToolDetailPageInner({ initialId }: { initialId: string }) {
  const params = useParams<{ id?: string }>();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { db, currentUser } = useAccessHub();

  const pathId = React.useMemo(() => {
    if (pathname) {
      const parts = pathname.split("/").filter(Boolean);
      if (parts[0] === "tools" && parts[1]) {
        return decodeURIComponent(parts[1]);
      }
    }
    return params?.id ?? initialId;
  }, [pathname, params?.id, initialId]);

  const tool =
    db.tools.find((t) => t.id === pathId && !t.archived) ??
    db.tools.find((t) => t.id === initialId && !t.archived);

  if (!tool) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          Tool record not available
        </h2>
        <p className="text-xs text-slate-500">
          This tool was removed or does not exist in the current catalogue.
        </p>
        <div>
          <Link
            href="/tools"
            className="inline-flex items-center rounded-xl bg-cyan-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cyan-800"
          >
            Back to Tools Catalogue
          </Link>
        </div>
      </div>
    );
  }

  const connector = getConnector(tool);
  const capabilities = connector.getCapabilities();
  const cat = getCatalogueEntry(tool.catalogueId);

  const guide = cat
    ? buildIntegrationGuide(cat, tool.integration.method)
    : buildIntegrationGuide(tool.name, tool.integration.method);

  const supportedMethods: ConnectionMethod[] = cat
    ? cat.connectionMethods
    : ["MANUAL", "API_TOKEN", "OAUTH2", "SCIM"];

  const toolGrants = db.grants.filter((g) => g.toolId === tool.id);
  const activeGrants = toolGrants.filter(
    (g) => g.status === "ACTIVE" || g.status === "SCHEDULED"
  );
  const cutoff30d = new Date("2026-09-07T00:00:00Z").getTime();
  const inactiveOver30DaysCount = activeGrants.filter(
    (g) => g.lastUsedAt && new Date(g.lastUsedAt).getTime() < cutoff30d
  ).length;

  const auditEvents = db.audit.filter(
    (ev) => ev.targetId === tool.id || ev.toolId === tool.id
  );

  return (
    <ToolDetailClient
      tool={tool}
      capabilities={capabilities}
      verificationStatus={cat?.verificationStatus ?? "MANUAL_ONLY"}
      guide={guide}
      supportedMethods={supportedMethods}
      grants={toolGrants}
      employees={db.employees}
      users={db.users}
      auditEvents={auditEvents}
      licenceSnapshot={{
        activeCount: activeGrants.length,
        inactiveOver30DaysCount,
        purchasedSeats: tool.purchasedSeats,
        source:
          capabilities.readLicenceUsage === "SUPPORTED" &&
          tool.integration.status === "CONNECTED"
            ? "PROVIDER_API"
            : "INTERNAL_RECORD",
      }}
      permissions={{
        canConfigure: canConfigureToolSettings(currentUser, tool),
        canTestOrReconnect: canTestOrReconnectIntegration(currentUser, tool),
        canRotateOrDisconnect: canRotateOrDisconnectSecrets(currentUser),
        canDeleteCustom: canDeleteCustomTool(currentUser),
      }}
      initialTab={searchParams.get("tab") ?? undefined}
    />
  );
}

export function ToolDetailPageClient({ initialId }: { initialId: string }) {
  return (
    <Suspense fallback={null}>
      <ToolDetailPageInner initialId={initialId} />
    </Suspense>
  );
}
