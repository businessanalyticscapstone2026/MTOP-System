import { Suspense, type ReactNode } from "react";

import { BottomNav } from "@/components/layout/bottom-nav";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { RealtimeRefresher } from "@/components/realtime-refresher";
import { SessionTimeout } from "@/components/session-timeout";
import { listNotifications } from "@/lib/data";
import type { SessionContext } from "@/lib/data";
import { isDemoMode } from "@/lib/env";

/**
 * Shared chrome for the administrator and staff consoles.
 *
 * The notifications query is streamed into its own Suspense boundaries so the
 * page body paints as soon as its data is ready. `listNotifications` is wrapped
 * in React `cache`, so the three consumers below still share one query.
 */
export function DashboardShell({
  session,
  children,
}: {
  session: SessionContext;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen bg-page">
      <Suspense fallback={<Sidebar role={session.role} unreadCount={0} />}>
        <SidebarWithNotifications role={session.role} />
      </Suspense>

      <div className="flex min-w-0 flex-1 flex-col">
        <Suspense
          fallback={
            <Topbar
              fullName={session.profile.full_name}
              role={session.role}
              email={session.profile.email}
              notifications={[]}
            />
          }
        >
          <TopbarWithNotifications session={session} />
        </Suspense>

        {isDemoMode() ? (
          <div className="border-b border-amber-200 bg-warning-50 px-4 py-2 text-[0.75rem] text-warning-600 lg:px-6">
            <strong className="font-semibold">Preview mode.</strong> Sample data is shown and every
            write action is disabled. Set <code>NEXT_PUBLIC_DEMO_MODE=false</code> and configure
            Supabase to use the live system.
          </div>
        ) : null}

        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 pb-24 lg:px-8 md:pb-6">{children}</main>

        <footer className="border-t border-line bg-white px-4 py-3 pb-24 text-center text-[0.6875rem] text-muted lg:px-8 md:pb-3">
          MTOP System — Municipality of Mabini, Batangas · Franchising and Tricycle Driver
          Registration with Descriptive and Prescriptive Analytics
        </footer>
      </div>

      <Suspense fallback={<BottomNav role={session.role} unreadCount={0} />}>
        <BottomNavWithNotifications role={session.role} />
      </Suspense>

      {/* Live updates for notifications and application decisions. */}
      <RealtimeRefresher />
      <SessionTimeout />
    </div>
  );
}

async function SidebarWithNotifications({ role }: { role: SessionContext["role"] }) {
  const notifications = await listNotifications(12);
  const unread = notifications.filter((notification) => !notification.read).length;
  return <Sidebar role={role} unreadCount={unread} />;
}

async function BottomNavWithNotifications({ role }: { role: SessionContext["role"] }) {
  const notifications = await listNotifications(12);
  const unread = notifications.filter((notification) => !notification.read).length;
  return <BottomNav role={role} unreadCount={unread} />;
}

async function TopbarWithNotifications({ session }: { session: SessionContext }) {
  const notifications = await listNotifications(12);
  return (
    <Topbar
      fullName={session.profile.full_name}
      role={session.role}
      email={session.profile.email}
      notifications={notifications}
    />
  );
}
