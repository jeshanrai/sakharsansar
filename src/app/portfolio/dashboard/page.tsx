"use client";

import { useState, useEffect, useCallback, useMemo, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { markInternalTraffic } from "@/lib/internal-traffic";
import AdminShell, { type Tab } from "./_components/AdminShell";
import { Toast, ConfirmDialog } from "./_components/primitives";
import OverviewPage from "./_pages/OverviewPage";
import OrdersPage from "./_pages/OrdersPage";
import EnquiriesPage from "./_pages/EnquiriesPage";
import SalesPage from "./_pages/SalesPage";
import DeliveryPage from "./_pages/DeliveryPage";
import ExpensesPage from "./_pages/ExpensesPage";
import B2BPage from "./_pages/B2BPage";
import UsersPage from "./_pages/UsersPage";
import SettingsPage from "./_pages/SettingsPage";
import StockPage from "./_pages/StockPage";
import CustomersPage from "./_pages/CustomersPage";
import ReportsPage from "./_pages/ReportsPage";
import ActivityPage from "./_pages/ActivityPage";
import { SeasonContext, type Season, type SeasonState } from "./_data/season";
import { PulseContext, type PulseState } from "./_data/pulse";
import { TabContext } from "./_data/tab";
import type { Pulse } from "./_data/types";

/** How often to check for new orders while the dashboard is on screen. */
const PULSE_MS = 60_000;

export default function Dashboard() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<Tab>("overview");
  const [adminName, setAdminName] = useState("");
  const [authReady, setAuthReady] = useState(false);
  const [toast, setToast] = useState<{ visible: boolean; message: string }>({ visible: false, message: "" });
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [seasons, setSeasons] = useState<Season[]>([{ number: 1, startsAt: null, endsAt: null, current: true }]);
  const [selected, setSelected] = useState(1);
  const [pulse, setPulse] = useState<Pulse | null>(null);
  const [tick, setTick] = useState(0);
  // Tabs opened in this year stay mounted (hidden) so going back is instant;
  // `visits` tells a tab it was opened again, so it refreshes in place.
  const [kept, setKept] = useState<{ year: number; tabs: Tab[] }>({ year: 0, tabs: [] });
  const [visits, setVisits] = useState<Partial<Record<Tab, number>>>({});
  // The newest order and enquiry seen so far, to notice new ones.
  const seen = useRef<{ order?: string; enquiry?: string } | null>(null);

  const current = seasons[seasons.length - 1].number;

  const applySeasons = useCallback(async (res: Response) => {
    if (!res.ok) return;
    const data: { seasons: Season[]; current: number } = await res.json();
    setSeasons(data.seasons);
    // Land on the current year, including straight after one is closed.
    setSelected(data.current);
  }, []);
  const loadSeasons = useCallback(async () => applySeasons(await apiFetch("/seasons")), [applySeasons]);

  useEffect(() => {
    const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
    if (!token) {
      router.replace("/portfolio");
      return;
    }
    // Who is signed in and which years exist don't depend on each other:
    // asked together, the first screen waits for one round trip, not two.
    Promise.all([apiFetch("/auth/me"), apiFetch("/seasons")])
      .then(async ([res, seasonsRes]) => {
        if (!res.ok) {
          router.replace("/portfolio");
          return;
        }
        const data = await res.json();
        await applySeasons(seasonsRes);
        markInternalTraffic();
        setAdminName(data.name);
        setIsOwner(data.isOwner === true);
        setAuthReady(true);
      })
      .catch(() => router.replace("/portfolio"));
  }, [router, applySeasons]);

  const season = useMemo<SeasonState>(
    () => ({
      seasons,
      current,
      selected,
      setSelected,
      isOwner,
      canEdit: isOwner || selected === current,
      refresh: loadSeasons,
    }),
    [seasons, current, selected, isOwner, loadSeasons],
  );

  const showToast = useCallback((message: string) => {
    setToast({ visible: true, message });
    setTimeout(() => setToast({ visible: false, message: "" }), 2400);
  }, []);

  // What needs attention, checked about once a minute, only while the tab is
  // visible (a hidden tab would keep Render and Neon awake for nothing). A
  // new order or enquiry gets a toast, and `tick` makes the lists refetch.
  useEffect(() => {
    if (!authReady) return;
    let live = true;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const res = await apiFetch("/dashboard/pulse").catch(() => null);
      if (!live || !res?.ok) return;
      const p: Pulse = await res.json();
      const prev = seen.current;
      const newOrder = !!prev && !!p.latestOrder && p.latestOrder.id !== prev.order;
      const newEnquiry = !!prev && !!p.latestEnquiry && p.latestEnquiry.id !== prev.enquiry;
      seen.current = { order: p.latestOrder?.id, enquiry: p.latestEnquiry?.id };
      setPulse(p);
      if (newOrder || newEnquiry) {
        setTick((t) => t + 1);
        showToast(newOrder ? `New order from ${p.latestOrder!.customer}` : `New enquiry from ${p.latestEnquiry!.name}`);
      }
    };
    void check();
    const timer = setInterval(check, PULSE_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [authReady, showToast]);

  const pulseState = useMemo<PulseState>(() => ({ pulse, tick }), [pulse, tick]);


  const openTab = (t: Tab) => {
    setKept((k) => {
      const tabs = k.year === selected ? k.tabs : [activeTab];
      return { year: selected, tabs: tabs.includes(t) ? tabs : [...tabs, t] };
    });
    setVisits((v) => ({ ...v, [t]: (v[t] ?? 0) + 1 }));
    setActiveTab(t);
  };
  // A year switch remounts the pages (key below); only the open one comes back.
  const mounted = new Set<Tab>(kept.year === selected ? [...kept.tabs, activeTab] : [activeTab]);
  const pane = (t: Tab, page: ReactNode) =>
    mounted.has(t) && (
      <TabContext.Provider key={t} value={{ visit: visits[t] ?? 0 }}>
        {/* A hidden page's animation restarts when it is shown again. */}
        <div hidden={t !== activeTab} className="animate-tab-in">{page}</div>
      </TabContext.Provider>
    );

  const handleLogout = () => {
    localStorage.removeItem("token");
    router.push("/portfolio");
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF6EE] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-[#B8763E] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <SeasonContext.Provider value={season}>
    <PulseContext.Provider value={pulseState}>
    <AdminShell
      activeTab={activeTab}
      onTabChange={openTab}
      adminName={adminName}
      roleLabel={isOwner ? "Owner" : "Staff"}
      onLogout={() => setLogoutOpen(true)}
      pulse={pulse}
    >
      {selected !== current && (
        <div className="mb-5 rounded-2xl border border-[#E8A857]/40 bg-[#E8A857]/10 px-4 py-3 text-sm text-[#5A3B22] flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>
            You&apos;re looking at <strong>Year {selected}</strong>, which is closed.{" "}
            {isOwner ? "As the owner you can still change its records." : "Its records can't be changed."}
          </span>
          <button onClick={() => setSelected(current)} className="font-semibold underline underline-offset-2">
            Back to Year {current}
          </button>
        </div>
      )}
      {/* Keyed by year so each page refetches and starts on page 1. */}
      <div key={selected}>
        {pane("overview", <OverviewPage adminName={adminName} />)}
        {pane("orders", <OrdersPage onToast={showToast} />)}
        {pane("enquiries", <EnquiriesPage onToast={showToast} />)}
        {pane("sales", <SalesPage onToast={showToast} />)}
        {pane("delivery", <DeliveryPage onToast={showToast} />)}
        {pane("expenses", <ExpensesPage onToast={showToast} />)}
        {pane("b2b", <B2BPage onToast={showToast} />)}
        {pane("users", <UsersPage />)}
        {pane("settings", <SettingsPage onToast={showToast} />)}
        {pane("stock", <StockPage onToast={showToast} />)}
        {pane("customers", <CustomersPage onToast={showToast} />)}
        {pane("reports", <ReportsPage />)}
        {pane("activity", <ActivityPage />)}
      </div>
      <Toast visible={toast.visible} message={toast.message} />
      <ConfirmDialog
        open={logoutOpen}
        onClose={() => setLogoutOpen(false)}
        onConfirm={handleLogout}
        title="Log out?"
        message="You'll need to sign in again to access the dashboard."
        variant="info"
        confirmLabel="Log out"
      />
    </AdminShell>
    </PulseContext.Provider>
    </SeasonContext.Provider>
  );
}
