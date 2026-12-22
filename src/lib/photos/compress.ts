import { DataError } from "@/lib/data/errors";
import { fitWithin, MAX_PHOTO_EDGE } from "@/lib/domain/photos";

/** 評估表上的小字在這個品質下，放大後仍看得清楚 */
const JPEG_QUALITY = 0.85;

export class PhotoReadError extends DataError {
  constructor() {
    super("這張照片無法讀取，請重試，或改選 JPG、PNG 格式的照片。");
  }
}

type Decoded = { image: CanvasImageSource; width: number; height: number; release: () => void };

async function decode(file: Blob): Promise<Decoded> {
  try {
    // 會依照片的方向資訊轉正
    const bitmap = await createImageBitmap(file);
    return { image: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
  } catch {
    // 部分瀏覽器只有 <img> 能讀 HEIC
    const url = URL.createObjectURL(file);
    const release = () => URL.revokeObjectURL(url);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      return { image, width: image.naturalWidth, height: image.naturalHeight, release };
    } catch {
      release();
      throw new PhotoReadError();
    }
  }
}

/** 縮到長邊 2000px 並重新存成 JPEG。重新繪製後只剩畫面，拍攝地點等 EXIF 資訊不會留下。 */
export async function compressPhoto(file: Blob): Promise<Blob> {
  const decoded = await decode(file);
  const canvas = document.createElement("canvas");
  try {
    const size = fitWithin(decoded.width, decoded.height, MAX_PHOTO_EDGE);
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) throw new PhotoReadError();
    context.fillStyle = "#fff"; // 透明的 PNG 轉成 JPEG 時，底色才不會變黑
    context.fillRect(0, 0, size.width, size.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(decoded.image, 0, 0, size.width, size.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
    if (!blob) throw new PhotoReadError();
    return blob;
  } finally {
    decoded.release();
    canvas.width = canvas.height = 0; // iPhone 要立刻釋放畫布的記憶體，才能連續處理多張
  }
}
