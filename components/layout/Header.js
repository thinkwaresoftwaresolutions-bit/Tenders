"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import {
  Menu,
  Search,
  Bell,
  LogOut,
  CheckCheck,
  ExternalLink,
  Calendar,
  ArrowLeft,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { StatusBadge } from "@/components/common/StatusBadge";
import {
  subscribeToNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from "@/services/notificationService";
import { subscribeToTenders, filterTendersForUser } from "@/services/tenderService";
import { formatDateTime } from "@/utils/formatters";
import { USER_ROLE_LABELS } from "@/constants/tenderConstants";

export function Header({ onOpenMobileSidebar }) {
  const { firebaseUser, userProfile, logout, isLocalMode } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [allTenders, setAllTenders] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [todayLabel, setTodayLabel] = useState("");

  const searchRef = useRef(null);
  const notifRef = useRef(null);

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setTodayLabel(
        now.toLocaleString("en-IN", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      );
    };
    updateClock();
    const id = setInterval(updateClock, 60000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!userProfile) return;
    const unsubNotif = subscribeToNotifications(userProfile, setNotifications);
    const unsubTenders = subscribeToTenders((list) => {
      setAllTenders(filterTendersForUser(list, userProfile));
    });
    return () => {
      unsubNotif();
      unsubTenders();
    };
  }, [userProfile]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setSearchOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const uid = userProfile?.uid || userProfile?.id;
  const unreadCount = notifications.filter((n) => !(n.readBy || []).includes(uid)).length;

  const displayName =
    userProfile?.name?.trim() ||
    firebaseUser?.displayName?.trim() ||
    userProfile?.email ||
    firebaseUser?.email ||
    "User";
  const roleLabel = USER_ROLE_LABELS[userProfile?.role] || userProfile?.role || "";
  const nameWords = displayName.split(/\s+/).filter(Boolean);
  const initials =
    nameWords.length >= 2
      ? `${nameWords[0][0]}${nameWords[1][0]}`.toUpperCase()
      : displayName.slice(0, 2).toUpperCase();

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const searchResults = trimmedQuery
    ? allTenders
        .filter(
          (t) =>
            (t.uniqueId || "").toLowerCase().includes(trimmedQuery) ||
            (t.tenderNumber || "").toLowerCase().includes(trimmedQuery) ||
            (t.firmName || "").toLowerCase().includes(trimmedQuery) ||
            (t.departmentName || "").toLowerCase().includes(trimmedQuery) ||
            (t.location || "").toLowerCase().includes(trimmedQuery)
        )
        .slice(0, 8)
    : [];

  const handleLogout = async () => {
    await logout();
    router.replace("/login");
  };

  return (
    <header className="h-16 bg-white border-b border-slate-200 px-2.5 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
      <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
          aria-label="Open menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        {pathname !== "/tender" && (
          <Link
            href="/tender"
            className="h-9 w-9 rounded-full bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 flex items-center justify-center shrink-0 transition-colors"
            title="Back to Main Page (Tender Hub)"
            aria-label="Back to Main Page"
          >
            <ArrowLeft className="h-4 w-4 stroke-[2.2]" />
          </Link>
        )}

        {/* User greeting + DB badge (matching reference header) */}
        <div className="hidden xl:flex items-center gap-2.5 shrink-0">
          <span className="text-xs">
            <span className="font-semibold text-slate-900">{displayName}</span>
            {roleLabel && (
              <span className="font-medium text-slate-600"> ({roleLabel})</span>
            )}
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 uppercase tracking-wide">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            {isLocalMode ? "LOCAL DB (TESTING)" : "FIRESTORE LIVE"}
          </span>
        </div>

        {/* Global Tender Search */}
        <div ref={searchRef} className="relative flex-1 min-w-0 max-w-md">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Search Tender ID, No, Firm, Dept..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#0b6e4f] focus:ring-2 focus:ring-[#0b6e4f]/15"
            />
          </div>

          {searchOpen && trimmedQuery.length > 0 && (
            <div className="fixed sm:absolute left-2 right-2 sm:left-0 sm:right-0 top-16 sm:top-auto sm:mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg z-40 max-h-80 overflow-y-auto">
              {searchResults.length === 0 ? (
                <div className="p-4 text-xs text-slate-500 text-center">
                  No tenders matching &ldquo;{searchQuery}&rdquo;
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {searchResults.map((t) => (
                    <Link
                      key={t.id}
                      href={`/tenders?id=${t.id}`}
                      onClick={() => {
                        setSearchOpen(false);
                        setSearchQuery("");
                      }}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-slate-50 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-[#0b6e4f]">
                            {t.uniqueId}
                          </span>
                          <span className="text-xs text-slate-500 truncate">
                            {t.tenderNumber}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 truncate mt-0.5">
                          {t.firmName} • {t.departmentName}
                        </p>
                      </div>
                      <StatusBadge status={t.status} type="tender" />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        {/* Date/Time Pill */}
        {todayLabel && (
          <div className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-medium text-slate-600">
            <Calendar className="h-3.5 w-3.5 text-slate-400" />
            <span>{todayLabel}</span>
          </div>
        )}

        {/* Notifications */}
        <div ref={notifRef} className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((prev) => !prev)}
            className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
            aria-label="Notifications"
          >
            <Bell className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="fixed sm:absolute left-2 right-2 sm:left-auto sm:right-0 top-16 sm:top-auto sm:mt-2 w-auto sm:w-96 bg-white border border-slate-200 rounded-xl shadow-xl z-40 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                <span className="text-xs font-semibold text-slate-800">
                  Notifications ({unreadCount} unread)
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => markAllNotificationsRead(notifications, uid)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0b6e4f] hover:underline"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Mark all read
                  </button>
                )}
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                {notifications.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    No notifications yet.
                  </div>
                ) : (
                  notifications.slice(0, 20).map((n) => {
                    const isRead = (n.readBy || []).includes(uid);
                    return (
                      <div
                        key={n.id}
                        className={`px-4 py-3 text-xs transition-colors ${
                          isRead ? "bg-white" : "bg-emerald-50/40"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-semibold text-slate-900">{n.title}</p>
                          {!isRead && (
                            <span className="h-2 w-2 rounded-full bg-[#0b6e4f] shrink-0 mt-1" />
                          )}
                        </div>
                        <p className="text-slate-600 mt-0.5 leading-relaxed">{n.message}</p>
                        <div className="flex items-center justify-between mt-2">
                          <span className="text-[11px] text-slate-400">
                            {formatDateTime(n.createdAt)}
                          </span>
                          <div className="flex items-center gap-2">
                            {!isRead && (
                              <button
                                type="button"
                                onClick={() => markNotificationRead(n.id, uid)}
                                className="text-[11px] text-slate-500 hover:text-slate-800"
                              >
                                Mark read
                              </button>
                            )}
                            {n.link && (
                              <Link
                                href={n.link}
                                onClick={() => {
                                  if (!isRead) markNotificationRead(n.id, uid);
                                  setNotifOpen(false);
                                }}
                                className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#0b6e4f] hover:underline"
                              >
                                Open
                                <ExternalLink className="h-3 w-3" />
                              </Link>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Logged-in User Avatar + Full Name */}
        <div
          className="flex items-center gap-2 pl-1.5 sm:pl-2.5 border-l border-slate-200"
          title={`${displayName}${roleLabel ? ` (${roleLabel})` : ""}`}
        >
          <div className="h-8 w-8 rounded-full bg-[#063b2b] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
            {initials}
          </div>
          <div className="hidden sm:flex flex-col leading-tight min-w-0">
            <span className="text-xs font-semibold text-slate-900 max-w-[180px] truncate">
              {displayName}
            </span>
            {roleLabel && (
              <span className="text-[10px] text-slate-500 max-w-[180px] truncate">
                {roleLabel}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:text-rose-600 transition-colors"
          title="Logout"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Logout</span>
        </button>
      </div>
    </header>
  );
}
