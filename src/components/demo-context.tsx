"use client";

import { createContext, useContext, useState, useSyncExternalStore } from "react";
import { demo } from "@/lib/data";
import type { Role } from "@/lib/domain/schemas";
import { photoTasks } from "@/lib/photos";

type DemoContextValue = {
  /** 讀到瀏覽器記住的身分之前是 null */
  role: Role | null;
  /** 每次重設加 1，用來讓頁面重新讀取資料 */
  resetCount: number;
  setRole: (role: Role) => void;
  reset: () => void;
};

const DemoContext = createContext<DemoContextValue | null>(null);

export function DemoProvider({ children }: { children: React.ReactNode }) {
  const role = useSyncExternalStore<Role | null>(demo.subscribe, demo.getRole, () => null);
  const [resetCount, setResetCount] = useState(0);

  function reset() {
    photoTasks.clear();
    demo.reset().catch(() => undefined); // 照片檔案清不掉時，畫面上也已經看不到
    setResetCount((count) => count + 1);
  }

  return <DemoContext value={{ role, resetCount, setRole: demo.setRole, reset }}>{children}</DemoContext>;
}

export function useDemo(): DemoContextValue {
  const value = useContext(DemoContext);
  if (!value) throw new Error("useDemo 必須在 DemoProvider 裡使用");
  return value;
}
