"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import {
  Coins,
  Ticket,
  Sparkles,
  LogOut,
  User as UserIcon,
  Bell,
  ExternalLink,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { signOut } from "next-auth/react";
import ProfileDrawer from "@/components/gpt/ProfileDrawer";
import { UserProfileData } from "@/types/gpt";

export interface HeaderUser {
  name?: string | null;
  email?: string | null;
  availableCoins: number;
  tickets?: number;
  avatarUrl?: string | null;
}

interface HeaderProps {
  user: HeaderUser;
  activeTab?: string;
  onNavigateTab?: (tab: string) => void;
}

interface NotificationItem {
  id: string;
  icon: string;
  label: string;
  description: string;
  coins: number;
  positive: boolean;
  createdAt: string;
}

function formatRelativeTime(dateString: string): string {
  try {
    const diff = Date.now() - new Date(dateString).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  } catch {
    return "Recent";
  }
}

export function Header({ user }: HeaderProps) {
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [profileData, setProfileData] = useState<UserProfileData | null>(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);

  const [coins, setCoins] = useState<number>(user.availableCoins || 0);
  const [tickets, setTickets] = useState<number>(user.tickets ?? 0);
  const [prevProps, setPrevProps] = useState({ coins: user.availableCoins, tickets: user.tickets });
  const [isCoinPulsing, setIsCoinPulsing] = useState(false);
  const [isTicketPulsing, setIsTicketPulsing] = useState(false);

  // Notification Bell States
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [isLoadingNotifications, setIsLoadingNotifications] = useState(false);
  const [hasUnread, setHasUnread] = useState(false);
  const notificationRef = useRef<HTMLDivElement>(null);

  // Sync state with props during render to avoid cascading effect renders
  if (prevProps.coins !== user.availableCoins || prevProps.tickets !== user.tickets) {
    setPrevProps({ coins: user.availableCoins, tickets: user.tickets });
    setCoins(user.availableCoins || 0);
    setTickets(user.tickets ?? 0);
  }

  // Fetch notifications from API
  const fetchNotifications = useCallback(async (showLoading = false) => {
    try {
      if (showLoading) setIsLoadingNotifications(true);
      const res = await fetch("/api/notifications");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.notifications)) {
          setNotifications(data.notifications);
          setHasUnread((data.unreadCount ?? 0) > 0);
        }
      }
    } catch (err) {
      console.error("Failed to load notifications:", err);
    } finally {
      setIsLoadingNotifications(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    fetch("/api/notifications")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!ignore && Array.isArray(data?.notifications)) {
          setNotifications(data.notifications);
          setHasUnread((data.unreadCount ?? 0) > 0);
        }
      })
      .catch((err) => {
        console.error("Failed to load notifications:", err);
      });

    return () => {
      ignore = true;
    };
  }, []);

  // Close notifications dropdown on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        notificationRef.current &&
        !notificationRef.current.contains(event.target as Node)
      ) {
        setIsNotificationsOpen(false);
      }
    }
    if (isNotificationsOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isNotificationsOpen]);

  // Listen for real-time balance updates dispatched across modules
  useEffect(() => {
    const handleUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<{
        newCoins?: number;
        coinsDelta?: number;
        newTickets?: number;
        ticketsDelta?: number;
      }>;
      if (customEvent?.detail) {
        if (typeof customEvent.detail.newCoins === "number") {
          setCoins(customEvent.detail.newCoins);
          setIsCoinPulsing(true);
          setTimeout(() => setIsCoinPulsing(false), 1500);
        } else if (typeof customEvent.detail.coinsDelta === "number") {
          setCoins((prev) => prev + (customEvent.detail.coinsDelta ?? 0));
          setIsCoinPulsing(true);
          setTimeout(() => setIsCoinPulsing(false), 1500);
        }

        if (typeof customEvent.detail.newTickets === "number") {
          setTickets(customEvent.detail.newTickets);
          setIsTicketPulsing(true);
          setTimeout(() => setIsTicketPulsing(false), 1500);
        } else if (typeof customEvent.detail.ticketsDelta === "number") {
          setTickets((prev) => prev + (customEvent.detail.ticketsDelta ?? 0));
          setIsTicketPulsing(true);
          setTimeout(() => setIsTicketPulsing(false), 1500);
        }

        // Refresh notifications when balance updates
        fetchNotifications();
      }
    };

    window.addEventListener("balance-updated", handleUpdate);
    return () => window.removeEventListener("balance-updated", handleUpdate);
  }, [fetchNotifications]);

  const usdValue = ((coins || 0) / 1000).toFixed(2);

  const handleOpenProfile = async () => {
    setIsProfileOpen(true);
    if (!isLoadingProfile) {
      setIsLoadingProfile(true);
      try {
        const res = await fetch("/api/user/profile");
        const data = await res.json();
        if (data.user) {
          setProfileData(data.user);
        }
      } catch (err) {
        console.error("Failed to load profile in header:", err);
      } finally {
        setIsLoadingProfile(false);
      }
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#E2E8F0] shadow-xs">
        <div className="max-w-xl md:max-w-3xl lg:max-w-5xl mx-auto px-3 sm:px-4 h-16 flex items-center justify-between gap-1.5 sm:gap-2">
          {/* Brand / Logo */}
          <Link
            href="/"
            className="flex items-center gap-2 text-left focus:outline-none cursor-pointer shrink-0 min-w-0"
          >
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#1769D2] flex items-center justify-center text-white shadow-xs shrink-0">
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
            </div>
            <div className="hidden min-[430px]:block min-w-0">
              <span className="text-sm sm:text-base font-bold tracking-tight text-[#102A43] block leading-tight truncate">
                GamesSurEarn
              </span>
              <span className="hidden sm:flex text-[11px] font-semibold text-[#1769D2] items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse inline-block" />
                Rewards Live
              </span>
            </div>
          </Link>

          {/* Currency & Balance Pills */}
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            {/* Coins / USD Pill */}
            <Link
              href="/withdraw"
              className={`flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-full transition-all active:scale-95 cursor-pointer shrink-0 ${
                isCoinPulsing
                  ? "bg-amber-100 border-2 border-amber-500 scale-105 shadow-md shadow-amber-500/20"
                  : "bg-[#EAF3FF] hover:bg-[#d9eaff] border border-[#BFDBFE]"
              }`}
              title="Click to withdraw"
            >
              <div
                className={`w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-amber-400 flex items-center justify-center shadow-xs transition-transform shrink-0 ${
                  isCoinPulsing ? "animate-bounce" : ""
                }`}
              >
                <Coins className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-950" />
              </div>
              <div className="flex flex-col text-left">
                <span
                  className={`text-[11px] sm:text-xs font-bold leading-none transition-colors ${
                    isCoinPulsing ? "text-amber-900" : "text-[#102A43]"
                  }`}
                >
                  {(coins || 0).toLocaleString()}
                </span>
                <span className="text-[9px] sm:text-[10px] font-semibold text-[#1769D2] leading-none mt-0.5">
                  ${usdValue}
                </span>
              </div>
            </Link>

            {/* Tickets Pill */}
            <Link
              href="/quests"
              className={`flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-full transition-all active:scale-95 cursor-pointer shrink-0 ${
                isTicketPulsing
                  ? "bg-indigo-100 border-2 border-indigo-500 scale-105 shadow-md shadow-indigo-500/20"
                  : "bg-[#F5F7FA] hover:bg-[#E2E8F0] border border-[#E2E8F0]"
              }`}
              title="View Quests & Raffles"
            >
              <Ticket
                className={`w-3.5 h-3.5 transition-colors shrink-0 ${
                  isTicketPulsing ? "text-indigo-600 animate-pulse" : "text-[#1769D2]"
                }`}
              />
              <span
                className={`text-[11px] sm:text-xs font-bold ${
                  isTicketPulsing ? "text-indigo-900" : "text-[#102A43]"
                }`}
              >
                {tickets}
              </span>
            </Link>

            {/* Notification Bell Dropdown */}
            <div className="relative shrink-0" ref={notificationRef}>
              <button
                onClick={() => {
                  const willOpen = !isNotificationsOpen;
                  setIsNotificationsOpen(willOpen);
                  if (willOpen && hasUnread) {
                    setHasUnread(false);
                    fetch("/api/notifications", { method: "PATCH" }).catch(() => {});
                  }
                }}
                className={`relative w-8 h-8 sm:w-9 sm:h-9 rounded-full border transition-all flex items-center justify-center cursor-pointer active:scale-95 ${
                  isNotificationsOpen
                    ? "bg-[#EAF3FF] border-[#1769D2] text-[#1769D2]"
                    : "border-[#E2E8F0] hover:bg-[#F5F7FA] text-[#64748B] hover:text-[#102A43]"
                }`}
                title="Notifications & Activity"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {hasUnread && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white animate-pulse" />
                )}
              </button>

              {/* Popover Dropdown */}
              {isNotificationsOpen && (
                <div className="absolute right-0 mt-2 w-[calc(100vw-1.5rem)] max-w-80 sm:w-88 bg-white rounded-2xl shadow-xl border border-[#E2E8F0] py-3 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                  {/* Dropdown Header */}
                  <div className="flex items-center justify-between px-4 pb-2.5 border-b border-[#F1F5F9]">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#102A43]">Recent Activity</span>
                      {notifications.length > 0 && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#EAF3FF] text-[#1769D2]">
                          {notifications.length}
                        </span>
                      )}
                    </div>
                    <button
                      onClick={() => fetchNotifications(true)}
                      className="text-[#94A3B8] hover:text-[#1769D2] transition-colors p-1 rounded-md"
                      title="Refresh"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${isLoadingNotifications ? "animate-spin" : ""}`}
                      />
                    </button>
                  </div>

                  {/* Dropdown Body */}
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#F8FAFC]">
                    {isLoadingNotifications ? (
                      <div className="flex items-center justify-center py-8 text-[#94A3B8]">
                        <Loader2 className="w-5 h-5 animate-spin" />
                      </div>
                    ) : notifications.length === 0 ? (
                      <div className="text-center py-8 px-4">
                        <div className="w-10 h-10 rounded-full bg-[#F5F7FA] text-lg flex items-center justify-center mx-auto mb-2 text-[#94A3B8]">
                          🔔
                        </div>
                        <p className="text-xs font-semibold text-[#102A43]">No activity yet</p>
                        <p className="text-[11px] text-[#64748B] mt-0.5">
                          Complete offers, watch ads, or check in daily to start earning!
                        </p>
                      </div>
                    ) : (
                      notifications.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-start gap-3 px-4 py-2.5 hover:bg-[#F8FAFC] transition-colors"
                        >
                          <div className="w-8 h-8 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] flex items-center justify-center text-sm shrink-0 mt-0.5">
                            {item.icon}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1">
                              <p className="text-xs font-bold text-[#102A43] truncate">
                                {item.label}
                              </p>
                              <span className="text-[10px] text-[#94A3B8] whitespace-nowrap">
                                {formatRelativeTime(item.createdAt)}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                              {item.description}
                            </p>
                          </div>
                          {item.coins > 0 && (
                            <span
                              className={`text-[11px] font-bold px-1.5 py-0.5 rounded-md shrink-0 ${
                                item.positive
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200/60"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {item.positive ? `+${item.coins.toLocaleString()}` : `-${item.coins.toLocaleString()}`}
                            </span>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  {/* Dropdown Footer */}
                  <div className="pt-2 px-4 border-t border-[#F1F5F9] mt-1 flex items-center justify-between">
                    <Link
                      href="/withdraw"
                      onClick={() => setIsNotificationsOpen(false)}
                      className="text-[11px] font-bold text-[#1769D2] hover:underline flex items-center gap-1"
                    >
                      View full ledger &amp; cashout
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Profile Avatar / Trigger */}
            <button
              onClick={handleOpenProfile}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#1769D2] hover:bg-[#1558b0] text-white font-bold text-xs flex items-center justify-center transition-all shadow-xs active:scale-95 cursor-pointer shrink-0"
              title="Account Profile"
            >
              {user.name ? user.name.slice(0, 1).toUpperCase() : <UserIcon className="w-4 h-4" />}
            </button>

            {/* Sign Out Button */}
            <button
              onClick={() => signOut({ callbackUrl: "/login" })}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-[#E2E8F0] hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 text-[#64748B] transition-all flex items-center justify-center cursor-pointer shrink-0"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Slide-out Account Profile Drawer */}
      {profileData && (
        <ProfileDrawer
          isOpen={isProfileOpen}
          onClose={() => setIsProfileOpen(false)}
          user={profileData}
        />
      )}
    </>
  );
}
