"use client";

import type { PictureMark } from "./types";

export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const OK_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];

/** Validate and downscale an uploaded photo to a JPEG data URL (keeps storage and PDFs lean). */
export async function imageFileToDataUrl(file: File, maxDim = 1800): Promise<string> {
  if (!OK_TYPES.includes(file.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) throw new Error("Unsupported image type. Use JPEG, PNG, WebP or HEIC.");
  if (file.size > MAX_IMAGE_BYTES) throw new Error("Image is larger than 15 MB.");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("This image could not be decoded on this device."));
      i.src = url;
    });
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return jpeg(c, 0.86);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The canvas gives its memory back at once: iPhones limit what all of them may hold together. */
const jpeg = (c: HTMLCanvasElement, quality: number) => {
  const url = c.toDataURL("image/jpeg", quality);
  c.width = c.height = 0;
  return url;
};

const loaded = (src: string) =>
  new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error("This image could not be decoded on this device."));
    i.src = src;
  });

/** A copy of the picture with a red ring around one spot. */
export async function withRing(dataUrl: string, m: PictureMark): Promise<string> {
  const img = await loaded(dataUrl);
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext("2d")!;
  g.drawImage(img, 0, 0);
  const line = Math.max(3, c.width * 0.008);
  for (const [color, width] of [["#FFFFFF", line * 1.9], ["#E4002B", line]] as const) {
    g.beginPath();
    g.arc(m.x * c.width, m.y * c.height, m.r * c.width, 0, Math.PI * 2);
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke();
  }
  return jpeg(c, 0.9);
}
