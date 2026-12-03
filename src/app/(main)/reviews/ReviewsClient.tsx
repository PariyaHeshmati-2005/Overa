"use client";

import { useMemo, useState } from "react";
import { faDateTime, faNumber, toPersianDigits } from "@/lib/format";

type ReviewItem = {
  id: string;
  rating: number;
  comment: string;
  createdAt: string;
  author: { id: string; name: string };
  listing: { id: string; title: string; image: string | null };
  reservationCode: string | null;
};

type Props = {
  reviews: ReviewItem[];
  listings: { id: string; title: string }[];
};

const PAGE_SIZE = 5;

function Stars({ rating }: { rating: number }) {
  return (
    <div className="flex text-amber-400">
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className={`material-symbols-outlined text-lg ${i <= rating ? "" : "text-outline-variant"}`}
          style={
            i <= rating ? { fontVariationSettings: '"FILL" 1' } : undefined
          }
        >
          star
        </span>
      ))}
    </div>
  );
}

/**
 * Simplified reviews console: every review is just the star count plus the
 * reviewer's own description — no host replies, no like/quick-answer options.
 */
export default function ReviewsClient({ reviews, listings }: Props) {
  const [q, setQ] = useState("");
  const [listingId, setListingId] = useState("all");
  const [rating, setRating] = useState("all");
  const [page, setPage] = useState(1);

  const ratingCounts = useMemo(() => {
    const c: Record<string, number> = {
      all: reviews.length,
      "5": 0,
      "4": 0,
      "3": 0,
      "2": 0,
      "1": 0,
    };
    for (const r of reviews) c[String(r.rating)] = (c[String(r.rating)] ?? 0) + 1;
    return c;
  }, [reviews]);

  const filtered = useMemo(() => {
    let list = [...reviews];
    if (listingId !== "all")
      list = list.filter((r) => r.listing.id === listingId);
    if (rating !== "all") list = list.filter((r) => r.rating === Number(rating));
    if (q.trim()) {
      const needle = q.trim();
      list = list.filter(
        (r) =>
          r.comment.includes(needle) ||
          r.author.name.includes(needle) ||
          (r.reservationCode ?? "").includes(needle) ||
          r.listing.title.includes(needle),
      );
    }
    list.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
    return list;
  }, [reviews, listingId, rating, q]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const shown = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  return (
    <>
      {/* Filters & Search Toolbar — simplified (stars + description only) */}
      <section className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-5 shadow-sm mb-8">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
          <div className="relative flex-1">
            <span className="absolute inset-y-0 right-3 flex items-center pointer-events-none text-on-surface-variant">
              <span className="material-symbols-outlined text-xl">search</span>
            </span>
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              className="w-full pr-10 pl-4 py-2.5 bg-surface-container-low border border-outline-variant/50 rounded-lg text-sm text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:ring-2 focus:ring-m3-primary focus:border-transparent transition-all"
              placeholder="جستجو در متن نظر، نام مستاجر، کد سفارش..."
              type="text"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={listingId}
              onChange={(e) => {
                setListingId(e.target.value);
                setPage(1);
              }}
              className="w-full sm:w-auto appearance-none bg-surface-container-low border border-outline-variant/50 rounded-lg px-3 py-2.5 text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-m3-primary cursor-pointer min-w-[170px]"
            >
              <option value="all">
                تمام کالاها ({faNumber(listings.length)} مورد فعال)
              </option>
              {listings.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </select>
            <select
              value={rating}
              onChange={(e) => {
                setRating(e.target.value);
                setPage(1);
              }}
              className="w-full sm:w-auto appearance-none bg-surface-container-low border border-outline-variant/50 rounded-lg px-3 py-2.5 text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-m3-primary cursor-pointer min-w-[150px]"
            >
              <option value="all">همه امتیازها ({faNumber(ratingCounts.all)})</option>
              <option value="5">۵ ستاره ({faNumber(ratingCounts["5"])})</option>
              <option value="4">۴ ستاره ({faNumber(ratingCounts["4"])})</option>
              <option value="3">۳ ستاره ({faNumber(ratingCounts["3"])})</option>
              <option value="2">۲ ستاره ({faNumber(ratingCounts["2"])})</option>
              <option value="1">۱ ستاره ({faNumber(ratingCounts["1"])})</option>
            </select>
            <button
              type="button"
              onClick={() => {
                setQ("");
                setListingId("all");
                setRating("all");
                setPage(1);
              }}
              className="size-10 rounded-lg bg-surface-container flex items-center justify-center text-on-surface-variant hover:text-m3-primary hover:bg-surface-container-high transition-colors"
              title="بازنشانی فیلترها"
            >
              <span className="material-symbols-outlined text-lg">refresh</span>
            </button>
          </div>
        </div>
      </section>

      {/* Review Cards — stars + the person's description, nothing else */}
      <div className="space-y-6">
        {shown.map((r) => (
          <article
            key={r.id}
            className="rounded-xl p-6 shadow-sm hover:shadow-md transition-shadow bg-surface-container-lowest border border-outline-variant/60"
          >
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b border-surface-container pb-4 pt-1">
              {/* Author & item info */}
              <div className="flex items-start gap-4">
                <div className="size-14 rounded-full bg-surface-container border-2 border-primary-fixed-dim flex items-center justify-center text-m3-primary font-black text-lg shrink-0">
                  {r.author.name?.trim()?.[0] ?? "ک"}
                </div>
                <div>
                  <h4 className="text-base font-bold text-on-surface">
                    {r.author.name}
                  </h4>
                  <p className="text-xs text-on-surface-variant mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-m3-primary">
                      calendar_today
                    </span>
                    تاریخ ثبت نظر: {faDateTime(r.createdAt)}
                    {r.reservationCode && (
                      <>
                        <span className="text-outline-variant">●</span>
                        <span>
                          کد رزرو:{" "}
                          <strong className="text-on-surface font-mono">
                            #{r.reservationCode}
                          </strong>
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>
              {/* Item thumbnail badge */}
              <div className="flex items-center gap-3 bg-surface-container-low px-3 py-2 rounded-lg border border-outline-variant/40 shrink-0">
                {r.listing.image ? (
                  <img
                    alt={r.listing.title}
                    className="size-12 object-cover rounded-md border border-outline-variant/60"
                    src={r.listing.image}
                  />
                ) : (
                  <div className="size-12 rounded-md border border-outline-variant/60 bg-surface-container flex items-center justify-center text-on-surface-variant">
                    <span className="material-symbols-outlined text-lg">
                      package_2
                    </span>
                  </div>
                )}
                <div>
                  <p className="text-xs text-on-surface-variant">
                    کالای اجاره‌شده:
                  </p>
                  <h5 className="text-xs font-bold text-on-surface">
                    {r.listing.title}
                  </h5>
                </div>
              </div>
            </div>

            {/* Rating stars */}
            <div className="flex flex-wrap items-center justify-between gap-3 my-4">
              <div className="flex items-center gap-2">
                <Stars rating={r.rating} />
                <span className="text-sm font-bold text-on-surface">
                  {toPersianDigits(r.rating)}.۰ از ۵
                </span>
              </div>
            </div>

            {/* Review body — the person's own description */}
            <p className="text-sm leading-relaxed text-on-surface/90">
              «{r.comment}»
            </p>
          </article>
        ))}

        {shown.length === 0 && (
          <div className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-10 shadow-sm flex flex-col items-center gap-3 text-center">
            <span className="material-symbols-outlined text-4xl text-outline-variant">
              rate_review
            </span>
            <p className="text-sm font-bold text-on-surface">
              دیدگاهی مطابق فیلترهای انتخابی یافت نشد
            </p>
            <p className="text-xs text-on-surface-variant">
              فیلترها را بازنشانی کنید یا منتظر دیدگاه‌های جدید بمانید.
            </p>
          </div>
        )}
      </div>

      {/* Pagination bar — source composition */}
      <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-4 bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-4">
        <p className="text-xs text-on-surface-variant font-medium">
          نمایش{" "}
          {faNumber(filtered.length === 0 ? 0 : (current - 1) * PAGE_SIZE + 1)}{" "}
          تا {faNumber(Math.min(current * PAGE_SIZE, filtered.length))} از{" "}
          {faNumber(filtered.length)} نظر ثبت‌شده
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={current <= 1}
            className="size-8 rounded-lg bg-surface-container flex items-center justify-center text-on-surface-variant hover:text-m3-primary disabled:opacity-50"
            title="قبلی"
          >
            <span className="material-symbols-outlined text-base">
              chevron_right
            </span>
          </button>
          {Array.from({ length: pages }).map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setPage(i + 1)}
              className={`size-8 rounded-lg text-xs font-bold ${
                current === i + 1
                  ? "bg-m3-primary text-white"
                  : "bg-surface-container text-on-surface hover:bg-surface-container-high"
              }`}
            >
              {toPersianDigits(i + 1)}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(pages, p + 1))}
            disabled={current >= pages}
            className="size-8 rounded-lg bg-surface-container flex items-center justify-center text-on-surface-variant hover:text-m3-primary disabled:opacity-50"
            title="بعدی"
          >
            <span className="material-symbols-outlined text-base">
              chevron_left
            </span>
          </button>
        </div>
      </div>
    </>
  );
}
