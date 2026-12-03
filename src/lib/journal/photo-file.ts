/**
 * Phase 6 · runs in the browser. Read when and where a photo was taken (EXIF), then shrink it before upload.
 * Re-drawing it on a canvas also strips the EXIF block, so the uploaded file carries no hidden GPS data;
 * the position is kept only in the trip's database row, which only trip members can read.
 */
export type PhotoInfo = { takenAt: string | null; lat: number | null; lng: number | null };

const pad = (n: number) => String(n).padStart(2, "0");

export async function readPhotoInfo(file: File): Promise<PhotoInfo> {
  try {
    const { parse } = await import("exifr");
    const tags = (await parse(file, {
      pick: ["DateTimeOriginal", "CreateDate", "GPSLatitude", "GPSLongitude", "GPSLatitudeRef", "GPSLongitudeRef"],
      gps: true,
    })) as { DateTimeOriginal?: Date; CreateDate?: Date; latitude?: number; longitude?: number } | undefined;
    const d = tags?.DateTimeOriginal ?? tags?.CreateDate;
    // Cameras store local wall-clock time; exifr reads it as a local Date, so local getters give it back unchanged.
    const takenAt =
      d instanceof Date && !Number.isNaN(d.getTime())
        ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
        : null;
    const ok = (n: unknown) => typeof n === "number" && Number.isFinite(n);
    return {
      takenAt,
      lat: ok(tags?.latitude) ? (tags?.latitude as number) : null,
      lng: ok(tags?.longitude) ? (tags?.longitude as number) : null,
    };
  } catch {
    return { takenAt: null, lat: null, lng: null };
  }
}

/** Longest side ≤ 1600 px, JPEG ~80%: a typical phone photo goes from 4 MB to ~300 KB. */
export async function shrinkPhoto(file: File, max = 1600): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.8));
  if (!blob) throw new Error("Couldn't read that image");
  return { blob, width, height };
}
