"use client";

import { can, type Permission } from "@/lib/domain/permissions";
import { useDemo } from "./demo-context";
import { EmptyState, LoadingState } from "./states";

type PageProps = {
  title: string;
  /** 需要這項權限才看得到內容 */
  permission?: Permission;
  children: React.ReactNode;
};

export function Page({ title, permission = "viewRecords", children }: PageProps) {
  const { role } = useDemo();
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="px-4 pt-5 text-2xl font-bold md:px-6">{title}</h1>
      <div className="p-4 md:px-6">
        {role === null ? (
          <LoadingState />
        ) : can(role, permission) ? (
          children
        ) : (
          <EmptyState title="此身分無法使用" description="請從畫面上方切換身分。" />
        )}
      </div>
    </div>
  );
}
