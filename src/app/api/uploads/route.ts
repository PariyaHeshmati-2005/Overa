import crypto from "node:crypto";
import { db } from "@/lib/db";
import { jsonError, jsonOk, requireUser } from "@/lib/api";

/**
 * POST /api/uploads
 *
 * Authenticated image upload to Cloudinary. Local filesystem writes are not
 * persistent on Vercel serverless functions, so uploaded listing photos must
 * live in durable object storage.
 */
const MAX_BYTES = 2.5 * 1024 * 1024;
const MIME_BY_PREFIX: Record<string, { ext: string; mime: string }> = {
  "data:image/jpeg;base64,": { ext: "jpg", mime: "image/jpeg" },
  "data:image/jpg;base64,": { ext: "jpg", mime: "image/jpeg" },
  "data:image/png;base64,": { ext: "png", mime: "image/png" },
  "data:image/webp;base64,": { ext: "webp", mime: "image/webp" },
};

function hasValidImageSignature(bytes: Buffer, mime: string): boolean {
  if (mime === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mime === "image/png") {
    return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  if (mime === "image/webp") {
    return bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  }
  return false;
}

export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    return jsonError(
      "فضای ذخیره‌سازی تصاویر هنوز روی سرور تنظیم نشده است. مدیر سایت باید متغیرهای Cloudinary را در تنظیمات محیطی اضافه کند.",
      503,
    );
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(cloudName)) {
    return jsonError("تنظیمات فضای ذخیره‌سازی تصاویر معتبر نیست.", 500);
  }

  const contentLength = Number(req.headers.get("content-length") ?? 0);
  if (contentLength > 3_600_000) {
    return jsonError("حجم تصویر پس از فشرده‌سازی هنوز زیاد است؛ تصویر کوچک‌تری انتخاب کنید.", 413);
  }

  const body = await req.json().catch(() => null);
  const dataUrl = typeof body?.dataUrl === "string" ? body.dataUrl : "";
  const prefix = Object.keys(MIME_BY_PREFIX).find((value) => dataUrl.startsWith(value));
  if (!prefix) {
    return jsonError("فقط تصویر با فرمت JPEG، PNG یا WEBP پذیرفته می‌شود.", 415);
  }

  const base64 = dataUrl.slice(prefix.length);
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64) || base64.length % 4 !== 0) {
    return jsonError("محتوای فایل تصویر معتبر نیست.", 422);
  }

  const bytes = Buffer.from(base64, "base64");
  if (bytes.length === 0) return jsonError("فایل تصویر خالی است.", 422);
  if (bytes.length > MAX_BYTES) {
    return jsonError("حجم تصویر پس از فشرده‌سازی باید کمتر از ۲٫۵ مگابایت باشد.", 413);
  }

  const imageType = MIME_BY_PREFIX[prefix];
  if (!hasValidImageSignature(bytes, imageType.mime)) {
    return jsonError("محتوای فایل با فرمت اعلام‌شده مطابقت ندارد.", 415);
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const folder = "overa/listings";
  const signature = crypto
    .createHash("sha1")
    .update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`)
    .digest("hex");

  const form = new FormData();
  const fileBuffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  form.set("file", new Blob([fileBuffer], { type: imageType.mime }), `listing-${crypto.randomUUID()}.${imageType.ext}`);
  form.set("api_key", apiKey);
  form.set("timestamp", String(timestamp));
  form.set("folder", folder);
  form.set("signature", signature);

  let cloudinaryResponse: Response;
  try {
    cloudinaryResponse = await fetch(
      `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
      { method: "POST", body: form },
    );
  } catch {
    return jsonError("ارتباط با فضای ذخیره‌سازی تصاویر برقرار نشد؛ دوباره تلاش کنید.", 502);
  }

  const uploaded = await cloudinaryResponse.json().catch(() => null);
  if (!cloudinaryResponse.ok || typeof uploaded?.secure_url !== "string" || !uploaded.secure_url.startsWith("https://res.cloudinary.com/")) {
    return jsonError("ذخیره تصویر انجام نشد؛ لطفاً دوباره تلاش کنید.", 502);
  }

  await db.auditLog.create({
    data: {
      actorId: auth.user.id,
      action: "IMAGE_UPLOAD",
      entityType: "ListingImage",
      entityId: null,
      meta: JSON.stringify({ size: bytes.length, ext: imageType.ext, provider: "cloudinary" }),
    },
  });

  return jsonOk({ url: uploaded.secure_url }, 201);
}
