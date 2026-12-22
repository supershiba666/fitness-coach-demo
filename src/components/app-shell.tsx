"use client";

import { usePathname } from "next/navigation";
import { demo } from "@/lib/data";
import { DemoBanner } from "./demo-banner";
import { DemoProvider, useDemo } from "./demo-context";
import { KeyboardInset } from "./keyboard-inset";
import { MainNav } from "./main-nav";
import { EmptyState } from "./states";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <DemoProvider>
      <Frame>{children}</Frame>
    </DemoProvider>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const { role, resetCount } = useDemo();
  // 四人比較佔滿一個畫面，由各欄自己捲動；導覽縮窄，寬度留給課表
  const isFullScreen = usePathname().startsWith("/compare");
  return (
    <>
      <KeyboardInset />
      <DemoBanner />
      <div className="md:flex">
        <MainNav narrow={isFullScreen} />
        {/* 換身分或重設後重新建立頁面，避免留下舊身分的畫面 */}
        <main
          key={`${role}-${resetCount}`}
          className={`min-w-0 flex-1 ${isFullScreen ? "" : "pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-8"}`}
        >
          {role === null || demo.hasActiveProfile() ? (
            children
          ) : (
            <div className="mx-auto max-w-6xl p-4 md:px-6">
              <EmptyState
                title="這個身分目前沒有啟用中的帳號"
                description="請從畫面上方切換成管理者，到「管理」的「帳號」恢復。"
              />
            </div>
          )}
        </main>
      </div>
    </>
  );
}
