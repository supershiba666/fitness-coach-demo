"use client";

import { useState } from "react";
import { primaryButton, secondaryButton } from "./styles";

type TabsProps = {
  label: string;
  tabs: { id: string; label: string; content: React.ReactNode }[];
  panelClassName?: string;
};

/** 頁面裡的分頁。沒有顯示的分頁仍保留，切換時已填的內容不會消失。 */
export function Tabs({ label, tabs, panelClassName }: TabsProps) {
  const [current, setCurrent] = useState(tabs[0]?.id);
  return (
    <>
      <div role="group" aria-label={label} className="mb-4 flex gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={tab.id === current}
            className={`${tab.id === current ? `${primaryButton} font-bold` : secondaryButton} max-md:flex-1 max-md:px-2`}
            onClick={() => setCurrent(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        <section key={tab.id} aria-label={tab.label} hidden={tab.id !== current} className={panelClassName}>
          {tab.content}
        </section>
      ))}
    </>
  );
}
