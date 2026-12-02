"use client";
import React, { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { Clock, Eye, ChevronRight, ChevronLeft, BookOpen, Globe, X, ArrowRight } from "lucide-react";
import NotificationToast, { useNotification } from "../components/NotificationToast";

// ─── Constants ────────────────────────────────────────────────────────────────

const CATEGORIES = [
  { value: "all",                label: "All" },
  { value: "Craftsmanship",      label: "Craftsmanship" },
  { value: "Culture & Heritage", label: "Culture & Heritage" },
  { value: "Decor Tips",         label: "Decor Tips" },
  { value: "Behind the Scenes",  label: "Behind the Scenes" },
  { value: "Exhibitions",        label: "Exhibitions" },
  { value: "News & Updates",     label: "News & Updates" },
  { value: "Spiritual",          label: "Spiritual" },
];

const FLAG = {
  india: "🇮🇳", usa: "🇺🇸", uk: "🇬🇧", uae: "🇦🇪",
  australia: "🇦🇺", canada: "🇨🇦", germany: "🇩🇪",
  france: "🇫🇷", japan: "🇯🇵", china: "🇨🇳", global: "🌍",
};
const countryFlag = (c) => FLAG[c?.toLowerCase()] || "🌐";

function slugifyCategory(cat) {
  return cat.toLowerCase().replace(/\s+&\s+/g, "-").replace(/\s+/g, "-");
}
const blogHref = (b) =>
  `/blog/${slugifyCategory(b.category)}/${b.country || "global"}/${b.slug}`;

const fmt = (d) =>
  new Date(d).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function Skeleton() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
      {[...Array(6)].map((_, i) => (
        <div key={i} className="bg-white rounded-2xl overflow-hidden animate-pulse border border-gray-100">
          <div className="h-48 bg-gray-200" />
          <div className="p-5 space-y-3">
            <div className="flex gap-2">
              <div className="h-5 bg-gray-200 rounded-full w-20" />
              <div className="h-5 bg-gray-200 rounded-full w-14" />
            </div>
            <div className="h-5 bg-gray-200 rounded w-5/6" />
            <div className="h-4 bg-gray-200 rounded w-full" />
            <div className="h-4 bg-gray-200 rounded w-3/4" />
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function BlogClient() {
  const router       = useRouter();
  const searchParams = useSearchParams();

  const [selectedCategory, setSelectedCategory] = useState(() => searchParams.get("category") || "all");
  const [selectedCountry,  setSelectedCountry]  = useState(() => searchParams.get("country")  || "all");
  const [currentPage,      setCurrentPage]      = useState(() => parseInt(searchParams.get("page") || "1", 10));

  const [blogs,              setBlogs]              = useState([]);
  const [featuredBlog,       setFeaturedBlog]       = useState(null);
  const [availableCountries, setAvailableCountries] = useState([]);
  const [totalPages,         setTotalPages]         = useState(1);
  const [totalItems,         setTotalItems]         = useState(0);
  const [loadingState,       setLoadingState]       = useState("initial");

  const { notification, showNotification, hideNotification } = useNotification();
  const abortRef        = useRef(null);
  const featuredFetched = useRef(false);

  // ── URL sync ────────────────────────────────────────────────────────────────
  const pushURL = useCallback((cat, country, page) => {
    const p = new URLSearchParams();
    if (cat     && cat     !== "all") p.set("category", cat);
    if (country && country !== "all") p.set("country",  country);
    if (page    && page    > 1)       p.set("page",     String(page));
    const qs = p.toString();
    router.replace(`/blog${qs ? `?${qs}` : ""}`, { scroll: false });
  }, [router]);

  // ── Fetch blogs ─────────────────────────────────────────────────────────────
  const fetchBlogs = useCallback(async (cat, country, page, mode = "filter") => {
    if (abortRef.current) abortRef.current.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setLoadingState(mode);
    try {
      const p = new URLSearchParams({ page: String(page), limit: "9" });
      if (cat     !== "all") p.set("category", cat);
      if (country !== "all") p.set("country",  country);

      const res  = await fetch(`/api/blogs?${p}`, { signal: ctrl.signal });
      const data = await res.json();

      if (data.success) {
        setBlogs(data.data);
        setTotalPages(data.pagination.totalPages);
        setCurrentPage(data.pagination.currentPage);
        setTotalItems(data.pagination.totalItems);
        if (data.countries?.length) setAvailableCountries(data.countries);
      } else {
        showNotification("Failed to load blogs", "error");
      }
    } catch (err) {
      if (err.name !== "AbortError") showNotification("Error loading blogs", "error");
    } finally {
      setLoadingState("idle");
    }
  }, [showNotification]);

  const fetchFeatured = useCallback(async () => {
    if (featuredFetched.current) return;
    featuredFetched.current = true;
    try {
      const res  = await fetch("/api/blogs?featured=true&limit=1");
      const data = await res.json();
      if (data.success && data.data.length > 0) setFeaturedBlog(data.data[0]);
    } catch {}
  }, []);

  useEffect(() => {
    const cat     = searchParams.get("category") || "all";
    const country = searchParams.get("country")  || "all";
    const page    = parseInt(searchParams.get("page") || "1", 10);
    fetchFeatured();
    fetchBlogs(cat, country, page, "initial");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Handlers ────────────────────────────────────────────────────────────────
  const handleCategoryChange = (cat) => {
    setSelectedCategory(cat);
    setCurrentPage(1);
    pushURL(cat, selectedCountry, 1);
    fetchBlogs(cat, selectedCountry, 1, "filter");
  };

  const handleCountryChange = (country) => {
    setSelectedCountry(country);
    setCurrentPage(1);
    pushURL(selectedCategory, country, 1);
    fetchBlogs(selectedCategory, country, 1, "filter");
  };

  const handlePageChange = (page) => {
    setCurrentPage(page);
    pushURL(selectedCategory, selectedCountry, page);
    fetchBlogs(selectedCategory, selectedCountry, page, "page");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const clearFilters = () => {
    setSelectedCategory("all");
    setSelectedCountry("all");
    setCurrentPage(1);
    pushURL("all", "all", 1);
    fetchBlogs("all", "all", 1, "filter");
  };

  const isFiltered = selectedCategory !== "all" || selectedCountry !== "all";
  const isLoading  = loadingState !== "idle";
  const isInitial  = loadingState === "initial";

  // pagination items
  const pageItems = (() => {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const set    = new Set([1, totalPages, currentPage - 1, currentPage, currentPage + 1].filter(p => p >= 1 && p <= totalPages));
    const sorted = [...set].sort((a, b) => a - b);
    const out    = [];
    sorted.forEach((p, i) => {
      if (i > 0 && p - sorted[i - 1] > 1) out.push(`gap-${p}`);
      out.push(p);
    });
    return out;
  })();

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-[#FBF7F2]">
      <NotificationToast notification={notification} onClose={hideNotification} />

      {/* ════════ HERO HEADER ════════ */}
      <section className="bg-[#FBF7F2] pt-12 pb-10 md:pt-20 md:pb-14 border-b border-[#E8DDD3]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
            <div>
              <span className="inline-block text-xs font-bold tracking-[0.2em] uppercase text-[#C08237] mb-4">
                Our Journal
              </span>
              <h1 className="playfair font-bold text-[2.4rem] sm:text-5xl md:text-6xl text-[#1C1410] leading-[1.05] max-w-xl">
                Stories of craft<br /> &amp; culture
              </h1>
            </div>
            <p className="text-[#7A6A5A] text-base md:text-lg leading-relaxed max-w-xs lg:text-right lg:mb-2">
              The artistry, heritage and people behind every piece we create.
            </p>
          </div>
        </div>
      </section>

      {/* ════════ STICKY FILTER BAR ════════ */}
      <div className="sticky top-0 z-20  backdrop-blur-md  ">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

          {/* ── Category pills ── */}
          <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar py-3">
            {CATEGORIES.map(({ value, label }) => {
              const active = selectedCategory === value;
              return (
                <button
                  key={value}
                  onClick={() => handleCategoryChange(value)}
                  className={`shrink-0 px-4 py-2 rounded-full text-[13px] font-semibold border transition-all duration-200 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C08237] focus-visible:ring-offset-1 ${
                    active
                      ? "bg-[#C08237] border-[#C08237] text-white shadow-sm"
                      : "bg-transparent border-[#D6C8BC] text-[#5C4A3A] hover:border-[#C08237] hover:text-[#C08237] hover:bg-[#FFF8F0]"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* ── Country pills (only when >0 countries) ── */}
          {availableCountries.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar pb-3">
              <div className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-widest text-[#9C8878] shrink-0 pr-3 mr-1 border-r border-[#E8DDD3]">
                <Globe className="w-3 h-3" />
                <span>Country</span>
              </div>
              <button
                onClick={() => handleCountryChange("all")}
                className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap border ${
                  selectedCountry === "all"
                    ? "bg-[#1C1410] border-[#1C1410] text-white"
                    : "bg-transparent border-[#D6C8BC] text-[#5C4A3A] hover:border-[#C08237] hover:text-[#C08237]"
                }`}
              >
                All countries
              </button>
              {availableCountries.map((c) => (
                <button
                  key={c}
                  onClick={() => handleCountryChange(c)}
                  className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize transition-all whitespace-nowrap border ${
                    selectedCountry === c
                      ? "bg-[#1C1410] border-[#1C1410] text-white"
                      : "bg-transparent border-[#D6C8BC] text-[#5C4A3A] hover:border-[#C08237] hover:text-[#C08237]"
                  }`}
                >
                   {c}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ════════ CONTENT ════════ */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 md:py-14">

        {/* ── Featured post ── */}
        {featuredBlog && currentPage === 1 && !isFiltered && !isInitial && (
          <div className="mb-14">
            <Link href={blogHref(featuredBlog)} className="group block">
              <div className="relative isolate overflow-hidden rounded-3xl min-h-[320px] sm:min-h-[420px] md:min-h-[500px] flex items-end">
                <Image
                  src={featuredBlog.coverImage || "/images/placeholder.png"}
                  alt={featuredBlog.title}
                  fill priority
                  className="object-contain -z-20 transition-transform duration-700 group-hover:scale-105"
                />
                {/* gradient */}
                {/* <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/90 via-black/50 to-black/5" /> */}

                <div className="w-full p-6 sm:p-8 md:p-12">
                  {/* badges */}
                  <div className="flex flex-wrap gap-2 mb-4">
                    {/* <span className="bg-[#C08237] text-white text-[11px] font-bold px-3 py-1 rounded-full tracking-wide">
                      ★ Featured
                    </span> */}
                    {/* <span className="bg-white/15 backdrop-blur-sm text-white text-[11px] font-semibold px-3 py-1 rounded-full">
                      {featuredBlog.category}
                    </span> */}
                    {/* {featuredBlog.country && featuredBlog.country !== "global" && (
                      <span className="bg-white/15 backdrop-blur-sm text-white text-[11px] font-semibold px-3 py-1 rounded-full capitalize">
                        {countryFlag(featuredBlog.country)} {featuredBlog.country}
                      </span>
                    )} */}
                  </div>

                  <h2 className="playfair font-bold text-2xl sm:text-3xl md:text-5xl text-white leading-tight mb-3 max-w-3xl">
                    {/* {featuredBlog.title} */}
                  </h2>
                  <p className="text-white/75 text-sm md:text-base leading-relaxed line-clamp-2 mb-6 max-w-2xl hidden sm:block">
                    {/* {featuredBlog.excerpt} */}
                  </p>

                  {/* <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs sm:text-sm text-white/65">
                      <span className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        {featuredBlog.readTime} min read
                      </span>
                      <span className="flex items-center gap-1.5">
                        <Eye className="w-3.5 h-3.5" />
                        {featuredBlog.views} views
                      </span>
                      <span className="hidden sm:block">
                        {fmt(featuredBlog.publishedAt || featuredBlog.createdAt)}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-2 bg-white text-[#1C1410] text-sm font-bold px-5 py-2.5 rounded-full group-hover:bg-[#C08237] group-hover:text-white transition-colors duration-300 shrink-0">
                      Read article
                      <ArrowRight className="w-4 h-4" />
                    </span>
                  </div> */}
                </div>
              </div>
            </Link>
          </div>
        )}

        {/* ── Result bar ── */}
        <div className="flex flex-wrap items-start sm:items-center justify-between gap-3 mb-8">
          <div>
            <h2 className="playfair font-bold text-2xl text-[#1C1410] mb-2">
              {isFiltered ? "Filtered articles" : "Latest articles"}
            </h2>
            {/* Active filter chips */}
            {isFiltered && (
              <div className="flex flex-wrap items-center gap-2">
                {selectedCategory !== "all" && (
                  <span className="inline-flex  items-center gap-1.5 bg-[#FFF3E8] text-[#C08237] text-xs font-semibold px-2 py-.5 rounded-full border border-[#F0C88A]">
                    {selectedCategory}
                    <button onClick={() => handleCategoryChange("all")} className="hover:opacity-70 transition-opacity">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
                {selectedCountry !== "all" && (
                  <span className="inline-flex text-center flex justify-center items-center gap-1.5 bg-[#F0F4F8] text-[#3A5A7A] text-xs font-semibold px-2 py-.5 rounded-full border border-[#C5D5E5] capitalize">
                   {selectedCountry}
                    <button onClick={() => handleCountryChange("all")} className="hover:opacity-70 transition-opacity">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
                <button
                  onClick={clearFilters}
                  className="text-xs text-[#9C8878] hover:text-[#C08237] underline underline-offset-2 transition-colors"
                >
                  Clear all
                </button>
              </div>
            )}
          </div>
          <span className="text-sm text-[#9C8878] font-medium shrink-0">
            {isLoading ? "Loading…" : `${totalItems} article${totalItems !== 1 ? "s" : ""}`}
          </span>
        </div>

        {/* ── Grid ── */}
        {isInitial ? (
          <Skeleton />
        ) : (
          <div className="relative">
            {/* Loading overlay — keeps existing cards visible during filter change */}
            {isLoading && (
              <div className="absolute inset-0 z-10 bg-[#FBF7F2]/80 backdrop-blur-[2px] rounded-2xl flex items-start justify-center pt-20 sm:pt-32">
                <div className="flex items-center gap-3 bg-white shadow-xl rounded-full px-6 py-3 border border-[#E8DDD3]">
                  <svg className="w-5 h-5 animate-spin text-[#C08237]" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                  </svg>
                  <span className="text-sm font-semibold text-[#5C4A3A]">Loading…</span>
                </div>
              </div>
            )}

            {blogs.length === 0 && !isLoading ? (
              <div className="text-center py-24 px-4">
                <div className="w-20 h-20 bg-[#F0EAE3] rounded-full flex items-center justify-center mx-auto mb-6">
                  <BookOpen className="w-9 h-9 text-[#C08237]" />
                </div>
                <h3 className="playfair font-bold text-2xl text-[#1C1410] mb-2">No articles found</h3>
                <p className="text-[#9C8878] mb-7">Try a different category or country</p>
                {isFiltered && (
                  <button
                    onClick={clearFilters}
                    className="px-7 py-3 bg-[#C08237] text-white rounded-full text-sm font-bold hover:bg-[#A66D2A] transition-colors"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {blogs.map((blog) => (
                  <Link key={blog._id} href={blogHref(blog)} className="group flex flex-col">
                    <article className="bg-white rounded-2xl overflow-hidden border border-[#EDE5DC] hover:border-[#C08237]/30 hover:shadow-xl transition-all duration-300 h-full flex flex-col group-hover:-translate-y-1">

                      {/* Cover */}
                      <div className="relative h-48 sm:h-52 overflow-hidden shrink-0">
                        <Image
                          src={blog.coverImage || "/images/placeholder.png"}
                          alt={blog.title}
                          fill
                          className="object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                        {/* Featured badge */}
                        {blog.featured && (
                          <span className="absolute top-3 left-3 bg-[#C08237] text-white text-[10px] font-bold tracking-wide px-2.5 py-1 rounded-full">
                            ★ Featured
                          </span>
                        )}
                        {/* Category overlay at bottom */}
                        <div className="absolute bottom-0 left-0 right-0 px-4 py-2.5 bg-gradient-to-t from-black/60 to-transparent flex items-end justify-between">
                          <span className="text-white text-[11px] font-semibold">
                            {blog.category}
                          </span>
                          {blog.country && blog.country !== "global" && (
                            <span className="text-white/85 text-[11px] font-medium capitalize">
                              {countryFlag(blog.country)} {blog.country}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Body */}
                      <div className="p-5 flex flex-col flex-1">
                        <h3 className="playfair font-bold text-[1.05rem] leading-snug text-[#1C1410] mb-2 group-hover:text-[#C08237] transition-colors line-clamp-2">
                          {blog.title}
                        </h3>
                        <p className="text-[#7A6A5A] text-[13px] leading-relaxed line-clamp-2 flex-1 mb-4">
                          {blog.excerpt}
                        </p>

                        {/* Footer */}
                        <div className="flex items-center justify-between pt-4 border-t border-[#F0E8E0]">
                          <div className="flex items-center gap-3 text-[#9C8878] text-[11px]">
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {blog.readTime} min
                            </span>
                            <span className="text-[#D6C8BC]">·</span>
                            <span>{fmt(blog.publishedAt || blog.createdAt)}</span>
                          </div>
                          <span className="text-[#C08237] group-hover:translate-x-1 transition-transform duration-200">
                            <ArrowRight className="w-4 h-4" />
                          </span>
                        </div>
                      </div>
                    </article>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── Pagination ── */}
        {totalPages > 1 && (
          <div className="flex justify-center items-center gap-1.5 mt-14">
            <button
              onClick={() => handlePageChange(currentPage - 1)}
              disabled={currentPage === 1}
              className="w-10 h-10 rounded-xl border border-[#D6C8BC] text-[#5C4A3A] flex items-center justify-center hover:border-[#C08237] hover:text-[#C08237] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            {pageItems.map((item) =>
              typeof item === "string" ? (
                <span key={item} className="w-10 h-10 flex items-center justify-center text-[#9C8878] text-sm select-none">
                  …
                </span>
              ) : (
                <button
                  key={item}
                  onClick={() => handlePageChange(item)}
                  className={`w-10 h-10 rounded-xl text-sm font-bold transition-colors ${
                    currentPage === item
                      ? "bg-[#C08237] text-white shadow-sm"
                      : "border border-[#D6C8BC] text-[#5C4A3A] hover:border-[#C08237] hover:text-[#C08237]"
                  }`}
                >
                  {item}
                </button>
              )
            )}

            <button
              onClick={() => handlePageChange(currentPage + 1)}
              disabled={currentPage === totalPages}
              className="w-10 h-10 rounded-xl border border-[#D6C8BC] text-[#5C4A3A] flex items-center justify-center hover:border-[#C08237] hover:text-[#C08237] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
