"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/dialogs";
import { errorMessage } from "@/components/paged-list";
import { dangerButton, secondaryButton } from "@/components/styles";
import { data } from "@/lib/data";
import type { AssessmentPhoto } from "@/lib/domain/schemas";

/** 還沒儲存的照片只有 id */
export type PhotoRef = Pick<AssessmentPhoto, "id"> & Partial<AssessmentPhoto>;

type PhotoImageProps = {
  photo: PhotoRef;
  no: number;
  className?: string;
  imageClassName: string;
  style?: React.CSSProperties;
};

/** 讀取並顯示一張照片。讀取中先佔好位置，讀不到時說明原因。 */
export function PhotoImage({ photo, no, className = "", imageClassName, style }: PhotoImageProps) {
  const { id, storage_path } = photo;
  const [result, setResult] = useState<{ url: string } | { error: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    data.getPhotoUrl({ id, storage_path }).then(
      (url) => {
        if (!cancelled) setResult({ url });
      },
      (error: unknown) => {
        if (!cancelled) setResult({ error: errorMessage(error) });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id, storage_path]);

  if (!result || "error" in result) {
    return (
      <span className={`grid place-items-center p-1 text-center text-sm ${className}`}>
        {result ? result.error : "載入中…"}
      </span>
    );
  }
  return (
    // 網址是 data: 或短效簽名網址，不需要也不能使用圖片最佳化。
    // eslint-disable-next-line @next/next/no-img-element
    <img src={result.url} alt={`評估表照片 ${no}`} decoding="async" className={imageClassName} style={style} />
  );
}

type PhotoThumbProps = { photo: PhotoRef; no: number; onOpen: () => void };

export function PhotoThumb({ photo, no, onOpen }: PhotoThumbProps) {
  return (
    <button
      type="button"
      aria-label={`放大照片 ${no}`}
      className="block aspect-3/4 w-full overflow-hidden rounded-lg bg-canvas text-muted"
      onClick={onOpen}
    >
      <PhotoImage photo={photo} no={no} className="h-full" imageClassName="h-full w-full object-cover" />
    </button>
  );
}

/** 唯讀的照片縮圖，點一下放大 */
export function PhotoGrid({ photos, profileName }: { photos: AssessmentPhoto[]; profileName: (id: string) => string }) {
  const [enlarged, setEnlarged] = useState<number | null>(null);
  return (
    <div>
      <ul className="grid grid-cols-3 gap-2">
        {photos.map((photo, index) => (
          <li key={photo.id}>
            <PhotoThumb photo={photo} no={index + 1} onOpen={() => setEnlarged(index)} />
          </li>
        ))}
      </ul>
      {enlarged !== null && (
        <PhotoViewer
          photos={photos}
          initialIndex={enlarged}
          describe={(photo) => (photo.uploaded_by ? `${profileName(photo.uploaded_by)} 上傳` : "")}
          onClose={() => setEnlarged(null)}
        />
      )}
    </div>
  );
}

type PhotoViewerProps = {
  photos: PhotoRef[];
  initialIndex: number;
  /** 照片下方的說明 */
  describe: (photo: PhotoRef) => string;
  /** 沒有提供，或回傳 false 時，不顯示刪除按鈕 */
  canDelete?: (photo: PhotoRef) => boolean;
  /** 刪除前確認視窗的說明 */
  deleteNote?: (photo: PhotoRef) => string;
  onDelete?: (photo: PhotoRef) => void;
  onClose: () => void;
};

const DOUBLE_TAP_MS = 350;

/** 全螢幕看照片：左右滑動或按箭頭切換，點兩下放大看字。 */
export function PhotoViewer(props: PhotoViewerProps) {
  const { photos, initialIndex, describe, canDelete, deleteNote, onDelete, onClose } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(initialIndex);
  /** 按箭頭後正在捲向的照片，途中經過的不算 */
  const target = useRef<number | null>(null);
  /** 放大中的照片，以及要放在畫面中間的位置（0 到 1） */
  const [zoom, setZoom] = useState<{ id: string; x: number; y: number } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const index = Math.min(position, photos.length - 1);
  const photo = photos[index]!;
  const zoomed = zoom?.id === photo.id;

  useLayoutEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    track.current?.scrollTo({ left: initialIndex * track.current.clientWidth, behavior: "instant" });
  }, [initialIndex]);

  function go(next: number) {
    if (next < 0 || next >= photos.length) return;
    setZoom(null);
    setPosition(next);
    target.current = next;
    // 到底時箭頭按鈕會消失，把焦點留在視窗裡，方向鍵才能繼續使用
    if (next === 0 || next === photos.length - 1) dialog.current?.focus();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.current?.scrollTo({ left: next * track.current.clientWidth, behavior: reduced ? "instant" : "smooth" });
  }

  function remove() {
    setConfirming(false);
    setZoom(null);
    onDelete?.(photo);
    if (photos.length === 1) onClose();
  }

  const arrow =
    "absolute top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-lg bg-white/90 text-2xl text-brand";

  return (
    <>
      <dialog
        ref={dialog}
        aria-label={`照片 ${index + 1}／${photos.length}`}
        tabIndex={-1}
        className="m-0 h-dvh max-h-none w-screen max-w-none bg-[#111] text-white outline-none"
        onClose={onClose}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") go(index - 1);
          else if (event.key === "ArrowRight") go(index + 1);
          else return;
          event.preventDefault();
        }}
      >
        <div className="flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
          <div className="flex items-center justify-between px-4 py-2">
            <p className="font-bold">
              照片 {index + 1}／{photos.length}
            </p>
            <button type="button" className={secondaryButton} onClick={onClose}>
              關閉
            </button>
          </div>

          <div className="relative min-h-0 flex-1">
            <div
              ref={track}
              className={`flex h-full snap-x snap-mandatory overscroll-contain [scrollbar-width:none] ${zoomed ? "overflow-hidden" : "overflow-x-auto"}`}
              onScroll={(event) => {
                if (event.target !== event.currentTarget || zoomed) return;
                const current = Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth);
                if (target.current !== null && target.current !== current) return;
                target.current = null;
                setPosition(current);
              }}
              onPointerDown={() => {
                target.current = null; // 使用者自己滑動
              }}
            >
              {photos.map((item, itemIndex) => (
                <div key={item.id} className="h-full w-full shrink-0 snap-center" aria-hidden={itemIndex !== index}>
                  {/* 只放前後各一張，避免手機同時載入太多大圖 */}
                  {Math.abs(itemIndex - index) <= 1 && (
                    <Slide
                      photo={item}
                      no={itemIndex + 1}
                      zoom={zoom?.id === item.id ? zoom : null}
                      onToggle={(x, y) => setZoom(zoom?.id === item.id ? null : { id: item.id, x, y })}
                    />
                  )}
                </div>
              ))}
            </div>
            {index > 0 && (
              <button type="button" aria-label="上一張" className={`${arrow} left-2`} onClick={() => go(index - 1)}>
                ‹
              </button>
            )}
            {index < photos.length - 1 && (
              <button type="button" aria-label="下一張" className={`${arrow} right-2`} onClick={() => go(index + 1)}>
                ›
              </button>
            )}
          </div>

          <p className="px-4 pt-2 text-center text-sm">
            {[describe(photo), zoomed ? "拖曳可移動" : "點兩下可再放大看字"].filter(Boolean).join("・")}
          </p>
          <div className="flex justify-between gap-3 px-4 py-2">
            <button
              type="button"
              className={secondaryButton}
              onClick={() => setZoom(zoomed ? null : { id: photo.id, x: 0.5, y: 0.5 })}
            >
              {zoomed ? "縮小" : "放大"}
            </button>
            {onDelete && canDelete?.(photo) && (
              <button type="button" className={dangerButton} onClick={() => setConfirming(true)}>
                刪除這張
              </button>
            )}
          </div>
        </div>
      </dialog>
      {confirming && (
        <ConfirmDialog
          title="刪除這張照片？"
          confirmLabel="刪除"
          danger
          onConfirm={remove}
          onClose={() => setConfirming(false)}
        >
          {deleteNote?.(photo)}
        </ConfirmDialog>
      )}
    </>
  );
}

type SlideProps = {
  photo: PhotoRef;
  no: number;
  zoom: { x: number; y: number } | null;
  onToggle: (x: number, y: number) => void;
};

function Slide({ photo, no, zoom, onToggle }: SlideProps) {
  const frame = useRef<HTMLDivElement>(null);
  const lastTap = useRef(0);

  // 放大後，把點到的地方移到畫面中間
  useLayoutEffect(() => {
    const element = frame.current;
    if (!element || !zoom) return;
    element.scrollTo({
      left: zoom.x * element.scrollWidth - element.clientWidth / 2,
      top: zoom.y * element.scrollHeight - element.clientHeight / 2,
      behavior: "instant",
    });
  }, [zoom]);

  function tap(event: React.MouseEvent<HTMLDivElement>) {
    const isDouble = event.timeStamp - lastTap.current < DOUBLE_TAP_MS;
    lastTap.current = isDouble ? 0 : event.timeStamp;
    const image = event.currentTarget.querySelector("img");
    if (!isDouble || !image) return;
    const box = image.getBoundingClientRect();
    const ratio = (value: number) => Math.min(1, Math.max(0, value));
    onToggle(ratio((event.clientX - box.left) / box.width), ratio((event.clientY - box.top) / box.height));
  }

  return (
    <div
      ref={frame}
      className={`h-full w-full touch-manipulation ${zoom ? "overflow-auto overscroll-contain" : "overflow-hidden"}`}
      onClick={tap}
    >
      <PhotoImage
        photo={photo}
        no={no}
        className="h-full"
        imageClassName={
          zoom ? "h-auto w-[max(250%,1500px)] max-w-none lg:w-[max(150%,1500px)]" : "h-full w-full object-contain"
        }
      />
    </div>
  );
}
