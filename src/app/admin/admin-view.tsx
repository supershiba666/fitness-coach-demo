"use client";

import { useEffect, useState } from "react";
import { NoticeToast, type Notice } from "@/components/notice-toast";
import { Tabs } from "@/components/tabs";
import { ExercisesTab } from "./exercises-tab";
import { ProfilesTab } from "./profiles-tab";
import { TraineesTab } from "./trainees-tab";

export function AdminView() {
  const [notice, setNotice] = useState<Notice | null>(null);

  // 提示會蓋住清單的按鈕，連續操作時不必每次關閉
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const onDone = (text: string) => setNotice({ text });
  return (
    <>
      <Tabs
        label="管理項目"
        tabs={[
          { id: "trainees", label: "學員編號", content: <TraineesTab onDone={onDone} /> },
          { id: "exercises", label: "動作清單", content: <ExercisesTab onDone={onDone} /> },
          { id: "profiles", label: "帳號", content: <ProfilesTab onDone={onDone} /> },
        ]}
      />
      {notice && <NoticeToast notice={notice} onClose={() => setNotice(null)} />}
    </>
  );
}
