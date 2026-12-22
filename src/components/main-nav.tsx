"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { can, type Permission } from "@/lib/domain/permissions";
import { useDemo } from "./demo-context";

type NavItem = {
  href: string;
  label: string;
  permission: Permission;
  /** 24×24 線條圖示 */
  icon: string;
  /** 從這一項進入的內頁 */
  childPath?: string;
};

const ITEMS: readonly NavItem[] = [
  {
    href: "/",
    label: "搜尋",
    permission: "viewRecords",
    icon: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM16 16l5 5",
    childPath: "/trainee",
  },
  { href: "/compare", label: "比較", permission: "viewRecords", icon: "M4 4h4v16H4zM10 4h4v16h-4zM16 4h4v16h-4z" },
  { href: "/export", label: "匯出", permission: "exportData", icon: "M12 4v11M7 10l5 5 5-5M4 20h16" },
  { href: "/admin", label: "管理", permission: "openAdmin", icon: "M4 7h16M4 12h16M4 17h16M8 5v4M16 10v4M10 15v4" },
];

/** narrow：電腦上也用圖示在上、文字在下的窄版 */
export function MainNav({ narrow = false }: { narrow?: boolean }) {
  const { role } = useDemo();
  const pathname = usePathname().replace(/\/$/, "") || "/";
  // 還沒讀到身分時，先用權限最少的唯讀，避免閃現不該看到的項目。
  const items = ITEMS.filter((item) => can(role ?? "viewer", item.permission));

  return (
    <nav
      aria-label="主要導覽"
      className={`fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:sticky md:top-(--banner-height) md:h-[calc(100dvh-var(--banner-height))] md:shrink-0 md:border-t-0 md:border-r ${
        narrow ? "md:w-20 md:p-2" : "md:w-48 md:p-3"
      }`}
    >
      <ul className="flex md:flex-col md:gap-1">
        {items.map((item) => {
          const active = pathname === item.href || pathname === item.childPath;
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-sm md:rounded-lg ${
                  narrow ? "" : "md:min-h-12 md:flex-row md:justify-start md:gap-3 md:px-3 md:text-base"
                } ${
                  active ? "font-bold text-brand md:bg-brand md:text-white" : "text-muted md:hover:bg-canvas"
                }`}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="size-6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d={item.icon} />
                </svg>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
