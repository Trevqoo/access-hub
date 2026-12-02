"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Activity,
  Bell,
  Boxes,
  Building2,
  CheckSquare,
  ChevronDown,
  ClipboardCheck,
  FileText,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings as SettingsIcon,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { markAllNotificationsReadAction } from "@/app/actions";
import { clearClientWorkspaceStore } from "@/lib/db/store";
import { formatDateTime, SYSTEM_ROLE_INFO } from "@/lib/domain/helpers";
import type {
  AppNotification,
  AppUser,
  EmployeeStatus,
  GrantStatus,
  WorkspaceSummary,
} from "@/lib/domain/types";
import {
  EmployeeStatusBadge,
  GrantStatusBadge,
  SystemRoleBadge,
  UserAvatar,
} from "@/components/ui/badges";
import { BrandMark } from "@/components/ui/brand-mark";

export interface GlobalSearchItem {
  id: string;
  category:
    | "Employees"
    | "SaaS Tools"
    | "Employee Access"
    | "Access Profiles"
    | "Approvals & Tasks"
    | "Administrators";
  title: string;
  subtitle: string;
  href: string;
  keywords: string;
  employeeStatus?: EmployeeStatus;
  grantStatus?: GrantStatus;
}

export interface ShellSummaryCounts {
  pendingApprovals: number;
  openTasks: number;
  attentionTools: number;
}

export function AppShell({
  currentUser,
  workspace,
  notifications,
  searchItems,
  counts,
  children,
}: {
  currentUser: AppUser;
  workspace: WorkspaceSummary;
  notifications: AppNotification[];
  searchItems: GlobalSearchItem[];
  counts: ShellSummaryCounts;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [, startTransition] = useTransition();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
        setNotifOpen(false);
        setAccountOpen(false);
        setMobileMenuOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.readAt),
    [notifications]
  );

  const filteredSearchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return searchItems.slice(0, 14);
    }
    return searchItems
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.keywords.toLowerCase().includes(q)
      )
      .slice(0, 24);
  }, [searchItems, searchQuery]);

  const groupedSearchResults = useMemo(() => {
    const map = new Map<GlobalSearchItem["category"], GlobalSearchItem[]>();
    for (const item of filteredSearchResults) {
      const list = map.get(item.category) ?? [];
      list.push(item);
      map.set(item.category, list);
    }
    return Array.from(map.entries());
  }, [filteredSearchResults]);

  const navItems = [
    { label: "Overview", href: "/", icon: LayoutDashboard, badge: null },
    { label: "Employees", href: "/employees", icon: Users, badge: null },
    {
      label: "Tools",
      href: "/tools",
      icon: Boxes,
      badge: counts.attentionTools > 0 ? `${counts.attentionTools}` : null,
      badgeTone: "warn" as const,
    },
    { label: "Access Profiles", href: "/access-profiles", icon: Layers, badge: null },
    {
      label: "Approvals",
      href: "/approvals",
      icon: ShieldCheck,
      badge: counts.pendingApprovals > 0 ? `${counts.pendingApprovals}` : null,
      badgeTone: "warn" as const,
    },
    {
      label: "Tasks",
      href: "/tasks",
      icon: CheckSquare,
      badge: counts.openTasks > 0 ? `${counts.openTasks}` : null,
      badgeTone: "info" as const,
    },
    { label: "Activity Log", href: "/activity-log", icon: Activity, badge: null },
    { label: "Access Reviews", href: "/access-reviews", icon: ClipboardCheck, badge: null },
    { label: "Settings", href: "/settings", icon: SettingsIcon, badge: null },
  ];

  async function handleLogout() {
    setAccountOpen(false);
    await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    clearClientWorkspaceStore();
    toast.success("Signed out.");
    router.push("/login");
    router.refresh();
  }

  function handleMarkAllRead() {
    startTransition(async () => {
      const res = await markAllNotificationsReadAction();
      if (res.ok) {
        toast.success(res.message);
      }
    });
  }

  function renderSidebarContent(onNavigate?: () => void) {
    return (
      <>
        <div>
          {/* Workspace Brand Header */}
          <div className="px-5 pt-5 pb-4 border-b border-slate-100">
            <Link href="/" onClick={onNavigate} className="block group">
              <div className="flex items-center gap-2.5">
                <BrandMark
                  logoUrl={workspace.logoUrl}
                  companyName={workspace.name}
                  size="md"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold tracking-tight text-slate-900 truncate">
                    {workspace.name}
                  </div>
                  <div className="text-[11px] font-medium text-cyan-700">
                    Access Hub
                  </div>
                </div>
              </div>
            </Link>
          </div>

          {/* Primary Navigation */}
          <nav aria-label="Main navigation" className="px-3 py-4 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  className={`flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition ${
                    isActive
                      ? "bg-cyan-50/90 text-cyan-950 border border-cyan-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 border border-transparent"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 ${
                        isActive ? "text-cyan-700" : "text-slate-400"
                      }`}
                    />
                    <span>{item.label}</span>
                  </span>
                  {item.badge ? (
                    <span
                      className={`inline-flex items-center justify-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        item.badgeTone === "warn"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-sky-100 text-sky-800"
                      }`}
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom Governance Standard Link & Role Context */}
        <div className="p-3 border-t border-slate-100 space-y-2">
          <Link
            href="/standard"
            onClick={onNavigate}
            className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
              pathname === "/standard"
                ? "bg-cyan-50 text-cyan-900 border border-cyan-200"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 border border-slate-200/70 bg-slate-50/60"
            }`}
          >
            <FileText className="h-3.5 w-3.5 text-cyan-700 shrink-0" />
            <div className="truncate">
              <div className="font-semibold text-slate-800">
                Access Lifecycle Standard
              </div>
              <div className="text-[11px] text-slate-500">
                Printable 1-page policy
              </div>
            </div>
          </Link>

          <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-2.5 text-[11px] text-slate-600">
            <div className="flex items-center justify-between font-medium text-slate-700">
              <span>Your Role</span>
              <span className="text-cyan-800 font-semibold">
                {SYSTEM_ROLE_INFO[currentUser.role].shortLabel}
              </span>
            </div>
            <p className="mt-1 text-slate-500 leading-snug line-clamp-2">
              {SYSTEM_ROLE_INFO[currentUser.role].description}
            </p>
          </div>
        </div>
      </>
    );
  }

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-slate-900">
      {/* DESKTOP SIDEBAR */}
      <aside className="no-print hidden lg:flex w-64 shrink-0 border-r border-slate-200/90 bg-white flex-col justify-between sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* MOBILE DRAWER */}
      {mobileMenuOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          className="no-print lg:hidden fixed inset-0 z-50 flex bg-slate-900/50 backdrop-blur-xs"
        >
          <div className="w-72 bg-white h-full flex flex-col justify-between shadow-2xl overflow-y-auto">
            <div className="flex items-center justify-end p-2 border-b border-slate-100">
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderSidebarContent(() => setMobileMenuOpen(false))}
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      ) : null}

      {/* MAIN COLUMN */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* TOP BAR */}
        <header className="no-print sticky top-0 z-30 h-16 border-b border-slate-200/90 bg-white/95 backdrop-blur px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
            >
              <Menu className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex items-center justify-between w-full max-w-md rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2 text-sm text-slate-500 hover:border-slate-300 hover:bg-slate-100/60 transition cursor-pointer"
            >
              <span className="flex items-center gap-2.5 truncate">
                <Search className="h-4 w-4 text-slate-400 shrink-0" />
                <span className="truncate">Search employees, tools or access…</span>
              </span>
              <kbd className="hidden sm:inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-500 shadow-2xs">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                onClick={() => {
                  setNotifOpen((prev) => !prev);
                  setAccountOpen(false);
                }}
                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition cursor-pointer"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifications.length > 0 ? (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white">
                    {unreadNotifications.length}
                  </span>
                ) : null}
              </button>

              {notifOpen ? (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl z-40">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Notifications
                      </h3>
                      <p className="text-xs text-slate-500">
                        {unreadNotifications.length} unread alert
                        {unreadNotifications.length === 1 ? "" : "s"}
                      </p>
                    </div>
                    {unreadNotifications.length > 0 ? (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="text-xs font-medium text-cyan-700 hover:text-cyan-900"
                      >
                        Mark all read
                      </button>
                    ) : null}
                  </div>
                  <div className="mt-2 max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-500">
                        No notifications right now.
                      </p>
                    ) : (
                      notifications.slice(0, 10).map((n) => (
                        <Link
                          key={n.id}
                          href={n.href ?? "/"}
                          onClick={() => setNotifOpen(false)}
                          className="block py-2.5 px-2 rounded-lg hover:bg-slate-50 transition"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-800">
                              {n.title}
                            </span>
                            {!n.readAt ? (
                              <span className="h-2 w-2 rounded-full bg-cyan-600 shrink-0 mt-1" />
                            ) : null}
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600 line-clamp-2">
                            {n.body}
                          </p>
                          <span className="mt-1 block text-[11px] text-slate-400">
                            {formatDateTime(n.at)}
                          </span>
                        </Link>
                      ))
                    )}
                  </div>
                </div>
              ) : null}
            </div>

            {/* Authenticated Account Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setAccountOpen((prev) => !prev);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white pl-2 pr-3 py-1.5 hover:bg-slate-50 transition cursor-pointer"
              >
                <UserAvatar
                  name={currentUser.name}
                  photoUrl={currentUser.avatarUrl}
                  size="sm"
                />
                <div className="text-left hidden sm:block">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-900">
                      {currentUser.name}
                    </span>
                    <SystemRoleBadge role={currentUser.role} />
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {currentUser.email}
                  </div>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>

              {accountOpen ? (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl z-40 space-y-3">
                  <div className="pb-2.5 border-b border-slate-100">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                      <Building2 className="h-3.5 w-3.5 text-cyan-700" />
                      <span className="truncate">{workspace.name}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {currentUser.name} · {currentUser.title}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <Link
                      href="/settings"
                      onClick={() => setAccountOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <SettingsIcon className="h-3.5 w-3.5 text-slate-500" />
                      <span>Workspace &amp; Team Settings</span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => void handleLogout()}
                      className="w-full flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        {/* PAGE CONTENT */}
        <main className="flex-1 px-4 sm:px-6 py-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* UNIVERSAL SEARCH MODAL */}
      {searchOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Global search"
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/40 backdrop-blur-[1px] pt-20 px-4"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
              <Search className="h-4 w-4 text-cyan-700 shrink-0" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search employees, tools, profiles or tasks…"
                className="w-full text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[420px] overflow-y-auto p-3 space-y-4">
              {groupedSearchResults.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="text-sm font-medium text-slate-700">
                    No matching records found
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Try searching by employee name, department, SaaS tool, or approval status.
                  </p>
                </div>
              ) : (
                groupedSearchResults.map(([category, items]) => (
                  <div key={category}>
                    <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {category}
                    </div>
                    <div className="space-y-1">
                      {items.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            router.push(item.href);
                          }}
                          className="w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-left hover:bg-slate-50 transition"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 truncate">
                              {item.title}
                            </div>
                            <div className="text-xs text-slate-500 truncate">
                              {item.subtitle}
                            </div>
                          </div>
                          <div className="shrink-0 flex items-center gap-2">
                            {item.employeeStatus ? (
                              <EmployeeStatusBadge status={item.employeeStatus} />
                            ) : null}
                            {item.grantStatus ? (
                              <GrantStatusBadge status={item.grantStatus} />
                            ) : null}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="border-t border-slate-100 bg-slate-50 px-4 py-2 flex items-center justify-between text-[11px] text-slate-500">
              <span>Search scoped to {workspace.name}</span>
              <span>ESC to close</span>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
