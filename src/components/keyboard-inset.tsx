"use client";

import { useEffect } from "react";

/** 小於這個高度的差距是網址列縮放，不是鍵盤 */
const MIN_KEYBOARD_HEIGHT = 100;

/**
 * 手機鍵盤會蓋住畫面下方，但不會改變版面高度。
 * 這裡把被蓋住的高度寫進 --keyboard-inset，讓儲存按鈕和視窗避開鍵盤。
 */
export function KeyboardInset() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      const covered = window.innerHeight - viewport.height - viewport.offsetTop;
      const isKeyboard = viewport.scale < 1.05 && covered > MIN_KEYBOARD_HEIGHT;
      document.documentElement.style.setProperty("--keyboard-inset", `${isKeyboard ? Math.round(covered) : 0}px`);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);
  return null;
}
