"use client";

import React, { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowRight,
  BookOpen,
  Boxes,
  CheckCircle2,
  ExternalLink,
  Filter,
  Plus,
  Search,
  Wrench,
  X,
} from "lucide-react";
import { addCatalogueToolAction, addCustomToolAction } from "@/app/actions";
import {
  buildIntegrationGuide,
  CAPABILITY_KEYS,
  CAPABILITY_LABELS,
  CAPABILITY_STATE_INFO,
  CATALOGUE_CATEGORIES,
  CONNECTION_METHOD_INFO,
  searchCatalogue,
  VERIFICATION_STATUS_INFO,
  type CapabilityKey,
  type CapabilityState,
  type CatalogueCategory,
  type CatalogueEntry,
  type ConnectionMethod,
} from "@/lib/catalogue";
import type {
  AccessGrant,
  ApprovalPolicy,
  AppUser,
  Tool,
} from "@/lib/domain/types";
import {
  ConnectionStatusBadge,
  TechnicalTermBadge,
  ToneBadge,
  ToolMark,
  UserAvatar,
} from "@/components/ui/badges";

export function ToolsClient({
  tools,
  grants,
  users,
  catalogue,
  canAddTool,
  initialAction,
}: {
  tools: Tool[];
  grants: AccessGrant[];
  users: AppUser[];
  catalogue: CatalogueEntry[];
  canAddTool: boolean;
  initialAction?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // Directory filters
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [modeFilter, setModeFilter] = useState<string>("ALL");

  // Add Tool Modal state
  const [addModalOpen, setAddModalOpen] = useState<boolean>(
    initialAction === "add"
  );
  const [addTab, setAddTab] = useState<"CATALOGUE" | "CUSTOM">("CATALOGUE");

  // Catalogue browser state
  const [catQuery, setCatQuery] = useState("");
  const [catCategory, setCatCategory] = useState<CatalogueCategory | "ALL">("ALL");
  const [selectedCatalogueEntry, setSelectedCatalogueEntry] =
    useState<CatalogueEntry | null>(
      () => catalogue.find((c) => c.id === "google-antigravity") ?? catalogue[0] ?? null
    );

  // Catalogue Tool Configuration Form
  const [accessMode, setAccessMode] = useState<Tool["accessMode"]>("AUTOMATIC");
  const [provisioning, setProvisioning] = useState<Tool["provisioning"]>("CONNECTOR");
  const [connectionMethod, setConnectionMethod] =
    useState<ConnectionMethod>("OAUTH2");
  const approvalPolicy: ApprovalPolicy = "ANY_ONE";
  const [primaryAdminId, setPrimaryAdminId] = useState<string>(
    () => users[0]?.id ?? ""
  );
  const [backupAdminId, setBackupAdminId] = useState<string>(
    () => users[1]?.id ?? users[0]?.id ?? ""
  );
  const [secretToken, setSecretToken] = useState<string>("");
  const [purchasedSeats, setPurchasedSeats] = useState<string>("25");
  const [manualInstructions, setManualInstructions] = useState<string>("");

  // Custom Tool Form
  const [customName, setCustomName] = useState("");
  const [customVendor, setCustomVendor] = useState("Internal Engineering");
  const [customCategory, setCustomCategory] =
    useState<CatalogueCategory>("Other");
  const [customDescription, setCustomDescription] = useState("");
  const [customWebsite, setCustomWebsite] = useState("");
  const [customDocUrl, setCustomDocUrl] = useState("");
  const [customAccessMode, setCustomAccessMode] =
    useState<Tool["accessMode"]>("APPROVAL_REQUIRED");
  const [customConnectionMethod, setCustomConnectionMethod] =
    useState<ConnectionMethod>("MANUAL");
  const [customManualInstructions, setCustomManualInstructions] = useState(
    "Provision user account in internal admin backoffice and verify role permissions."
  );
  const [customCapabilities, setCustomCapabilities] = useState<
    Record<CapabilityKey, CapabilityState>
  >(() => {
    const init = {} as Record<CapabilityKey, CapabilityState>;
    for (const key of CAPABILITY_KEYS) {
      init[key] = "MANUAL";
    }
    return init;
  });

  // Active users count per tool
  const activeCountByTool = useMemo(() => {
    const map = new Map<string, number>();
    for (const g of grants) {
      if (g.status === "ACTIVE" || g.status === "SCHEDULED") {
        map.set(g.toolId, (map.get(g.toolId) ?? 0) + 1);
      }
    }
    return map;
  }, [grants]);

  const filteredTools = useMemo(() => {
    return tools.filter((t) => {
      if (categoryFilter !== "ALL" && t.category !== categoryFilter) return false;
      if (statusFilter !== "ALL" && t.integration.status !== statusFilter)
        return false;
      if (modeFilter !== "ALL" && t.accessMode !== modeFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const match =
          t.name.toLowerCase().includes(q) ||
          t.vendor.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [tools, categoryFilter, statusFilter, modeFilter, search]);

  const catalogueMatches = useMemo(() => {
    return searchCatalogue(catQuery, { category: catCategory }).map(
      (r) => r.entry
    );
  }, [catQuery, catCategory]);

  const selectedGuide = useMemo(
    () =>
      selectedCatalogueEntry
        ? buildIntegrationGuide(selectedCatalogueEntry, connectionMethod)
        : null,
    [selectedCatalogueEntry, connectionMethod]
  );

  function selectCatalogueProduct(entry: CatalogueEntry) {
    setSelectedCatalogueEntry(entry);
    setConnectionMethod(entry.recommendedConnection);
    if (entry.recommendedConnection === "MANUAL") {
      setAccessMode("MANUAL");
      setProvisioning("MANUAL");
    } else {
      setAccessMode("AUTOMATIC");
      setProvisioning("CONNECTOR");
    }
    setManualInstructions(
      `Sign in to ${entry.productName} admin console and assign the requested user role.`
    );
  }

  function handleUseManualInstead() {
    setConnectionMethod("MANUAL");
    setAccessMode("MANUAL");
    setProvisioning("MANUAL");
    toast.info(
      "Switched to Manual Provisioning fallback. Access Hub will create tasks for Tool Admins instead of calling an API."
    );
  }

  function handleSubmitCatalogueTool(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCatalogueEntry) return;
    startTransition(async () => {
      const res = await addCatalogueToolAction({
        catalogueId: selectedCatalogueEntry.id,
        accessMode,
        provisioning,
        connectionMethod,
        approvalPolicy,
        primaryAdminId,
        backupAdminIds: backupAdminId ? [backupAdminId] : [],
        approverIds: [primaryAdminId],
        secretToken: secretToken.trim() || null,
        apiUrl: null,
        purchasedSeats: purchasedSeats ? Number(purchasedSeats) : null,
        manualInstructions,
      });

      if (res.ok && res.data?.toolId) {
        toast.success(res.message);
        setAddModalOpen(false);
        router.push(`/tools/${res.data.toolId}`);
      } else {
        toast.error(res.message);
      }
    });
  }

  function handleSubmitCustomTool(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await addCustomToolAction({
        name: customName,
        vendor: customVendor,
        category: customCategory,
        description: customDescription,
        website: customWebsite,
        documentationUrl: customDocUrl,
        accessMode: customAccessMode,
        connectionMethod: customConnectionMethod,
        primaryAdminId,
        backupAdminIds: backupAdminId ? [backupAdminId] : [],
        approverIds: [primaryAdminId],
        manualInstructions: customManualInstructions,
        capabilities: customCapabilities,
      });

      if (res.ok && res.data?.toolId) {
        toast.success(res.message);
        setAddModalOpen(false);
        router.push(`/tools/${res.data.toolId}`);
      } else {
        toast.error(res.message);
      }
    });
  }

  const configuredIds = useMemo(
    () => new Set(tools.map((t) => t.id)),
    [tools]
  );

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            SaaS Tools &amp; Connectors
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {tools.length} configured tools · Backed by a {catalogue.length}-product verified SaaS Catalogue with honest capability matrices.
          </p>
        </div>

        {canAddTool ? (
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-cyan-700 px-4 py-2.5 text-xs font-semibold text-white shadow-2xs hover:bg-cyan-800 transition"
          >
            <Plus className="h-4 w-4" />
            <span>Add Tool from Catalogue ({catalogue.length})</span>
          </button>
        ) : null}
      </div>

      {/* FILTERS */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Filter className="h-3.5 w-3.5" />
            <span>Filters:</span>
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-700"
          >
            <option value="ALL">All Categories</option>
            {CATALOGUE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-700"
          >
            <option value="ALL">All Access Modes</option>
            <option value="AUTOMATIC">Automatic Provisioning</option>
            <option value="APPROVAL_REQUIRED">Approval Required</option>
            <option value="MANUAL">Manual Provisioning</option>
            <option value="NOT_CONNECTED">Not Connected</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-700"
          >
            <option value="ALL">All Connection States</option>
            <option value="CONNECTED">✓ Connected</option>
            <option value="AUTH_EXPIRED">⚠ Authentication Expired</option>
            <option value="CONNECTION_ERROR">✕ Connection Error</option>
            <option value="MANUAL_ONLY">• Manual Only</option>
          </select>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter configured tools…"
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-1.5 text-xs text-slate-900"
          />
        </div>
      </div>

      {/* CONFIGURED TOOLS GRID */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filteredTools.map((tool) => {
          const activeUsers = activeCountByTool.get(tool.id) ?? 0;
          const primaryAdmin = users.find((u) => u.id === tool.primaryAdminId);

          return (
            <div
              key={tool.id}
              className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs hover:border-cyan-300 transition flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <ToolMark
                      name={tool.name}
                      category={tool.category}
                      size="lg"
                    />
                    <div>
                      <div className="flex items-center gap-1.5">
                        <Link
                          href={`/tools/${tool.id}`}
                          className="text-sm font-semibold text-slate-900 hover:text-cyan-800"
                        >
                          {tool.name}
                        </Link>
                        {tool.isCustom ? (
                          <ToneBadge tone="brand" label="Custom" />
                        ) : null}
                      </div>
                      <div className="text-xs text-slate-500">
                        {tool.vendor} · {tool.category}
                      </div>
                    </div>
                  </div>
                  <ConnectionStatusBadge status={tool.integration.status} />
                </div>

                <p className="mt-3 text-xs text-slate-600 line-clamp-2">
                  {tool.description}
                </p>

                {tool.integration.lastError ? (
                  <div className="mt-2.5 rounded-xl border border-red-200 bg-red-50/70 px-3 py-2 text-[11px] text-red-800">
                    {tool.integration.lastError}
                  </div>
                ) : null}

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <TechnicalTermBadge
                    conceptKey={
                      tool.integration.method === "OAUTH2"
                        ? "OAUTH"
                        : tool.integration.method
                    }
                    labelOverride={
                      CONNECTION_METHOD_INFO[tool.integration.method].label
                    }
                  />
                  <ToneBadge
                    tone={
                      tool.accessMode === "AUTOMATIC"
                        ? "ok"
                        : tool.accessMode === "APPROVAL_REQUIRED"
                          ? "warn"
                          : "info"
                    }
                    symbol={
                      tool.accessMode === "AUTOMATIC"
                        ? "⚡"
                        : tool.accessMode === "APPROVAL_REQUIRED"
                          ? "⏳"
                          : "•"
                    }
                    label={
                      tool.accessMode === "AUTOMATIC"
                        ? "Automatic"
                        : tool.accessMode === "APPROVAL_REQUIRED"
                          ? "Approval Required"
                          : "Manual"
                    }
                  />
                  <ToneBadge
                    tone="off"
                    label={
                      tool.purchasedSeats
                        ? `${activeUsers}/${tool.purchasedSeats} seats`
                        : `${activeUsers} active users`
                    }
                  />
                </div>
              </div>

              <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  {primaryAdmin ? (
                    <>
                      <UserAvatar
                        name={primaryAdmin.name}
                        photoUrl={primaryAdmin.avatarUrl}
                        size="xs"
                      />
                      <span className="text-slate-600 truncate">
                        Owner: <strong className="text-slate-800">{primaryAdmin.name}</strong>
                      </span>
                    </>
                  ) : (
                    <span className="text-slate-400">No owner assigned</span>
                  )}
                </div>

                <Link
                  href={`/tools/${tool.id}`}
                  className="inline-flex items-center gap-1 font-semibold text-cyan-700 hover:text-cyan-900 shrink-0"
                >
                  <span>Configure</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          );
        })}
      </div>

      {/* ADD TOOL MODAL (SAAS CATALOGUE + CUSTOM TOOL) */}
      {addModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4 overflow-y-auto"
        >
          <div className="w-full max-w-5xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden my-6">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Boxes className="h-5 w-5 text-cyan-700" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Add SaaS Tool to Access Hub
                  </h2>
                  <p className="text-xs text-slate-500">
                    Search {catalogue.length} real SaaS products with pre-verified capability matrices or register a custom internal tool.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Mode Switch Tabs */}
            <div className="px-6 pt-3 border-b border-slate-200 flex items-center gap-3 bg-white">
              <button
                type="button"
                onClick={() => setAddTab("CATALOGUE")}
                className={`border-b-2 pb-2.5 px-2 text-xs font-semibold transition ${
                  addTab === "CATALOGUE"
                    ? "border-cyan-700 text-cyan-900"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                1. Verified SaaS Catalogue ({catalogue.length} Products)
              </button>
              <button
                type="button"
                onClick={() => setAddTab("CUSTOM")}
                className={`border-b-2 pb-2.5 px-2 text-xs font-semibold transition ${
                  addTab === "CUSTOM"
                    ? "border-cyan-700 text-cyan-900"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                2. Custom / Internal Tool
              </button>
            </div>

            {addTab === "CATALOGUE" ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 max-h-[72vh] overflow-hidden">
                {/* LEFT COLUMN: AUTOCOMPLETE & CATEGORY BROWSER */}
                <div className="lg:col-span-5 border-r border-slate-200 p-4 flex flex-col max-h-[72vh]">
                  <div className="space-y-2.5">
                    <div className="relative">
                      <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={catQuery}
                        onChange={(e) => setCatQuery(e.target.value)}
                        placeholder="Type 'goo', 'Antigravity', 'Stripe', 'G Suite'…"
                        className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-xs text-slate-900 focus:border-cyan-700 focus:outline-none"
                      />
                    </div>

                    <select
                      value={catCategory}
                      onChange={(e) =>
                        setCatCategory(
                          e.target.value as CatalogueCategory | "ALL"
                        )
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700"
                    >
                      <option value="ALL">All 16 SaaS Categories ({catalogue.length})</option>
                      {CATALOGUE_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="mt-3 flex-1 overflow-y-auto divide-y divide-slate-100 pr-1">
                    {catalogueMatches.map((entry) => {
                      const isSelected = selectedCatalogueEntry?.id === entry.id;
                      const alreadyAdded = configuredIds.has(entry.id);
                      const ver =
                        VERIFICATION_STATUS_INFO[entry.verificationStatus];
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => selectCatalogueProduct(entry)}
                          className={`w-full py-2.5 px-3 text-left rounded-xl transition flex items-center justify-between gap-2 ${
                            isSelected
                              ? "bg-cyan-50/90 border border-cyan-200"
                              : "hover:bg-slate-50"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-semibold text-slate-900 truncate">
                                {entry.productName}
                              </span>
                              {alreadyAdded ? (
                                <span className="rounded bg-slate-100 px-1.5 py-0.2 text-[10px] font-medium text-slate-600">
                                  Configured
                                </span>
                              ) : null}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {entry.vendorName} · {entry.category}
                            </div>
                          </div>
                          <ToneBadge tone={ver.tone} label={ver.label} />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* RIGHT COLUMN: PRODUCT DETAILS, CAPABILITY MATRIX, GUIDE & CONFIG */}
                <div className="lg:col-span-7 p-5 overflow-y-auto max-h-[72vh] space-y-5">
                  {selectedCatalogueEntry ? (
                    <form onSubmit={handleSubmitCatalogueTool} className="space-y-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <ToolMark
                            name={selectedCatalogueEntry.productName}
                            category={selectedCatalogueEntry.category}
                            size="lg"
                          />
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="text-base font-semibold text-slate-900">
                                {selectedCatalogueEntry.productName}
                              </h3>
                              <ToneBadge
                                tone={
                                  VERIFICATION_STATUS_INFO[
                                    selectedCatalogueEntry.verificationStatus
                                  ].tone
                                }
                                label={
                                  VERIFICATION_STATUS_INFO[
                                    selectedCatalogueEntry.verificationStatus
                                  ].label
                                }
                              />
                            </div>
                            <p className="text-xs text-slate-500">
                              {selectedCatalogueEntry.vendorName} ·{" "}
                              {selectedCatalogueEntry.category}
                            </p>
                          </div>
                        </div>

                        {selectedCatalogueEntry.officialApiDocumentation ||
                        selectedCatalogueEntry.officialAdminDocumentation ? (
                          <a
                            href={
                              selectedCatalogueEntry.officialApiDocumentation ??
                              selectedCatalogueEntry.officialAdminDocumentation ??
                              "#"
                            }
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-cyan-800 hover:bg-slate-50"
                          >
                            <BookOpen className="h-3.5 w-3.5" />
                            <span>Official Docs</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : null}
                      </div>

                      <p className="text-xs text-slate-600">
                        {selectedCatalogueEntry.description}
                      </p>

                      {/* Honest Capability Matrix */}
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                        <div className="text-xs font-semibold text-slate-900 mb-2">
                          Provider Capability Matrix (Verified Information Rule)
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {CAPABILITY_KEYS.map((key) => {
                            const state =
                              selectedCatalogueEntry.supportedCapabilities[key];
                            const stateInfo = CAPABILITY_STATE_INFO[state];
                            return (
                              <div
                                key={key}
                                className="rounded-lg bg-white border border-slate-200/80 px-2.5 py-1.5 flex items-center justify-between gap-1"
                              >
                                <span className="text-[11px] text-slate-700 truncate">
                                  {CAPABILITY_LABELS[key]}
                                </span>
                                <ToneBadge
                                  tone={stateInfo.tone}
                                  label={stateInfo.label}
                                />
                              </div>
                            );
                          })}
                        </div>
                        <p className="mt-2 text-[11px] text-slate-500">
                          {selectedCatalogueEntry.notes}
                        </p>
                      </div>

                      {/* Integration Guide & Manual Fallback */}
                      {selectedGuide ? (
                        <div className="rounded-xl border border-cyan-200/80 bg-cyan-50/40 p-3.5 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-cyan-950">
                              Step-by-Step Integration Guide ({selectedGuide.methodLabel})
                            </span>
                            <button
                              type="button"
                              onClick={handleUseManualInstead}
                              className="inline-flex items-center gap-1 rounded-lg border border-cyan-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-cyan-900 hover:bg-cyan-50"
                            >
                              <Wrench className="h-3 w-3" />
                              <span>Use Manual Provisioning Instead</span>
                            </button>
                          </div>
                          <ol className="list-decimal list-inside space-y-1 text-[11px] text-cyan-900">
                            {selectedGuide.steps.map((s, idx) => (
                              <li key={idx}>{s}</li>
                            ))}
                          </ol>
                        </div>
                      ) : null}

                      {/* Configuration Inputs */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700">
                            Access Mode
                          </label>
                          <select
                            value={accessMode}
                            onChange={(e) =>
                              setAccessMode(e.target.value as Tool["accessMode"])
                            }
                            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                          >
                            <option value="AUTOMATIC">Automatic</option>
                            <option value="APPROVAL_REQUIRED">Approval Required</option>
                            <option value="MANUAL">Manual Only</option>
                            <option value="NOT_CONNECTED">Not Connected</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-700">
                            Connection Method
                          </label>
                          <select
                            value={connectionMethod}
                            onChange={(e) =>
                              setConnectionMethod(
                                e.target.value as ConnectionMethod
                              )
                            }
                            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                          >
                            {selectedCatalogueEntry.connectionMethods.map(
                              (m) => (
                                <option key={m} value={m}>
                                  {CONNECTION_METHOD_INFO[m].label}
                                </option>
                              )
                            )}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-700">
                            Primary Tool Admin
                          </label>
                          <select
                            value={primaryAdminId}
                            onChange={(e) => setPrimaryAdminId(e.target.value)}
                            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                          >
                            {users
                              .filter((u) => u.status === "ACTIVE")
                              .map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.name} ({u.role.replace("_", " ")})
                                </option>
                              ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700">
                            Backup Admin
                          </label>
                          <select
                            value={backupAdminId}
                            onChange={(e) => setBackupAdminId(e.target.value)}
                            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                          >
                            {users
                              .filter((u) => u.status === "ACTIVE")
                              .map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.name}
                                </option>
                              ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-700">
                            Purchased Seats (Optional)
                          </label>
                          <input
                            type="number"
                            value={purchasedSeats}
                            onChange={(e) => setPurchasedSeats(e.target.value)}
                            placeholder="25"
                            className="mt-1 w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs text-slate-900"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-700">
                            API Token / Secret (Server-Vaulted)
                          </label>
                          <input
                            type="password"
                            value={secretToken}
                            onChange={(e) => setSecretToken(e.target.value)}
                            placeholder="Optional demo secret…"
                            className="mt-1 w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs text-slate-900"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2.5 pt-2">
                        <button
                          type="button"
                          onClick={() => setAddModalOpen(false)}
                          className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={
                            isPending ||
                            configuredIds.has(selectedCatalogueEntry.id)
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-40"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>
                            {configuredIds.has(selectedCatalogueEntry.id)
                              ? "Already Configured"
                              : `Add ${selectedCatalogueEntry.productName}`}
                          </span>
                        </button>
                      </div>
                    </form>
                  ) : null}
                </div>
              </div>
            ) : (
              /* CUSTOM TOOL FORM (Section 38) */
              <form
                onSubmit={handleSubmitCustomTool}
                className="p-6 space-y-4 max-h-[72vh] overflow-y-auto"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Custom Tool Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder="e.g. Internal Billing Portal"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Vendor / Owner *
                    </label>
                    <input
                      type="text"
                      required
                      value={customVendor}
                      onChange={(e) => setCustomVendor(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Category *
                    </label>
                    <select
                      value={customCategory}
                      onChange={(e) =>
                        setCustomCategory(e.target.value as CatalogueCategory)
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      {CATALOGUE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Description *
                  </label>
                  <input
                    type="text"
                    required
                    value={customDescription}
                    onChange={(e) => setCustomDescription(e.target.value)}
                    placeholder="Describe what this internal or custom tool is used for…"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Access Mode
                    </label>
                    <select
                      value={customAccessMode}
                      onChange={(e) =>
                        setCustomAccessMode(e.target.value as Tool["accessMode"])
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="MANUAL">Manual Provisioning</option>
                      <option value="APPROVAL_REQUIRED">Approval Required</option>
                      <option value="AUTOMATIC">Automatic</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Connection Method
                    </label>
                    <select
                      value={customConnectionMethod}
                      onChange={(e) =>
                        setCustomConnectionMethod(
                          e.target.value as ConnectionMethod
                        )
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="MANUAL">Manual Provisioning</option>
                      <option value="API_TOKEN">API Token</option>
                      <option value="SCIM">SCIM 2.0</option>
                      <option value="OAUTH2">OAuth 2.0</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Primary Tool Admin
                    </label>
                    <select
                      value={primaryAdminId}
                      onChange={(e) => setPrimaryAdminId(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      {users
                        .filter((u) => u.status === "ACTIVE")
                        .map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Website URL (Optional)
                    </label>
                    <input
                      type="url"
                      value={customWebsite}
                      onChange={(e) => setCustomWebsite(e.target.value)}
                      placeholder="https://internal.company.com"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Documentation URL (Optional)
                    </label>
                    <input
                      type="url"
                      value={customDocUrl}
                      onChange={(e) => setCustomDocUrl(e.target.value)}
                      placeholder="https://docs.internal.company.com"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Manual Provisioning Runbook / Instructions *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={customManualInstructions}
                    onChange={(e) => setCustomManualInstructions(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                {/* Custom Capability Matrix */}
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-2">
                    Declare Tool Capabilities (Confirmed by Administrator)
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {CAPABILITY_KEYS.map((key) => (
                      <div
                        key={key}
                        className="rounded-lg border border-slate-200 p-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="truncate text-[11px] font-medium text-slate-700">
                          {CAPABILITY_LABELS[key]}
                        </span>
                        <select
                          value={customCapabilities[key]}
                          onChange={(e) =>
                            setCustomCapabilities((prev) => ({
                              ...prev,
                              [key]: e.target.value as CapabilityState,
                            }))
                          }
                          className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px]"
                        >
                          <option value="MANUAL">Manual</option>
                          <option value="SUPPORTED">Supported</option>
                          <option value="NOT_SUPPORTED">Not Supported</option>
                          <option value="UNKNOWN">Unknown</option>
                        </select>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setAddModalOpen(false)}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isPending || customName.trim().length < 2}
                    className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-40"
                  >
                    Create Custom Tool
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
