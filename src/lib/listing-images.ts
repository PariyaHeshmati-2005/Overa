import { Buffer } from "node:buffer";

const DATA_IMAGE_PREFIX = "data:image/jpeg;base64,";
const MAX_IMAGE_BYTES = 220 * 1024;
const MAX_IMAGE_URL_LENGTH = 310_000;
const MAX_TOTAL_DATA_URL_LENGTH = 2_450_000;

/**
 * Normalizes listing image references and validates compact JPEG data URLs.
 * Device images are stored in the existing ListingImage.url text column, so
 * no separate object-storage account or server filesystem is required.
 */
export function normalizeListingImages(value: unknown): {
  images: string[];
  error: string | null;
} {
  const values = Array.isArray(value) ? value.slice(0, 8) : [];
  const images: string[] = [];
  let totalDataUrlLength = 0;

  for (const entry of values) {
    if (typeof entry !== "string") continue;
    const image = entry.trim();
    if (!image) continue;

    if (image.startsWith("data:")) {
      if (!image.startsWith(DATA_IMAGE_PREFIX)) {
        return {
          images: [],
          error: "تصویر انتخاب‌شده معتبر نیست؛ لطفاً یک عکس JPG، PNG یا WEBP انتخاب کنید.",
        };
      }
      if (
        image.length > MAX_IMAGE_URL_LENGTH ||
        !Number.isInteger(image.length) ||
        totalDataUrlLength + image.length > MAX_TOTAL_DATA_URL_LENGTH
      ) {
        return {
          images: [],
          error: "حجم مجموع تصاویر زیاد است؛ تعداد یا اندازه عکس‌ها را کمتر کنید.",
        };
      }

      const base64 = image.slice(DATA_IMAGE_PREFIX.length);
      if (
        base64.length === 0 ||
        base64.length % 4 !== 0 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)
      ) {
        return { images: [], error: "محتوای یکی از تصاویر معتبر نیست." };
      }

      const bytes = Buffer.from(base64, "base64");
      if (
        bytes.length === 0 ||
        bytes.length > MAX_IMAGE_BYTES ||
        bytes[0] !== 0xff ||
        bytes[1] !== 0xd8 ||
        bytes[2] !== 0xff
      ) {
        return {
          images: [],
          error: "هر تصویر باید پس از فشرده‌سازی کمتر از ۲۲۰ کیلوبایت باشد.",
        };
      }

      totalDataUrlLength += image.length;
      images.push(image);
      continue;
    }

    if (image.length > 2048) {
      return { images: [], error: "نشانی یکی از تصاویر بیش از حد طولانی است." };
    }

    // Keep existing local sample-image paths and legacy Cloudinary URLs intact.
    images.push(
      image.startsWith("/") || image.startsWith("https://res.cloudinary.com/")
        ? image
        : `/assets/img/${image}`,
    );
  }

  return { images, error: null };
}
