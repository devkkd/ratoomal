"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useInquiryCartStore } from "@/store/inquiryCartStore";
import { useWishlistStore } from "@/store/wishlistStore";

function getSessionId() {
  if (typeof window === "undefined") return "";
  let id = sessionStorage.getItem("ratoomal_csess_id");
  if (!id) {
    id = "cs_" + Date.now().toString(36) + "_" + Math.random().toString(36).substring(2, 9);
    sessionStorage.setItem("ratoomal_csess_id", id);
  }
  return id;
}

function getUserEmail() {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("userEmail") || "";
}

function getCartSnapshot() {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem("inquiry_cart_store");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const cart = parsed.cart || parsed.state?.cart || [];
    return Array.isArray(cart) ? cart : [];
  } catch {
    return [];
  }
}

function getWishlistSnapshot() {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem("wishlist_store");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const wishlist = parsed.wishlist || parsed.state?.wishlist || [];
    return Array.isArray(wishlist) ? wishlist : [];
  } catch {
    return [];
  }
}

function formatPageTitle(pathname, searchParams) {
  if (!pathname || pathname === "/") return "Homepage";

  const lower = pathname.toLowerCase();
  if (lower.startsWith("/custom-orders")) return "Custom Orders Page";
  if (lower.startsWith("/contact-us") || lower.startsWith("/contact")) return "Contact Us Page";
  if (lower.startsWith("/about")) return "About Us Page";
  if (lower.startsWith("/inquiry-cart")) return "Inquiry Cart Page";
  if (lower.startsWith("/cart")) return "Cart Page";
  if (lower.startsWith("/productinquiry")) return "Product Inquiry Form";
  if (lower.startsWith("/wishlist")) return "Wishlist Page";
  if (lower.startsWith("/animal")) return "Animal Sculptures Collection";
  if (lower.startsWith("/god-figure")) return "God Figures Collection";
  if (lower.startsWith("/utility-decor")) return "Utility Decor Collection";
  if (lower.startsWith("/exhibitions")) return "Exhibitions Page";
  if (lower.startsWith("/blog")) return "Blog & Articles";
  if (lower.startsWith("/faq")) return "FAQ Page";
  if (lower.startsWith("/testimonials")) return "Client Testimonials";
  if (lower.startsWith("/login")) return "Login Page";
  if (lower.startsWith("/signup")) return "Sign Up Page";

  if (lower.startsWith("/category")) {
    const cat = searchParams?.get("category") || searchParams?.get("sub") || "";
    return cat ? `Category: ${cat}` : "Product Collections Page";
  }

  if (lower.startsWith("/product/") || lower.startsWith("/products/")) {
    const slug = pathname.split("/").filter(Boolean).pop();
    if (slug) {
      const formatted = slug.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      return `Product: ${formatted}`;
    }
    return "Product Details";
  }

  return pathname;
}

function getActionType(pathname) {
  if (!pathname || pathname === "/") return "page_view";
  const lower = pathname.toLowerCase();
  if (lower.startsWith("/custom-orders")) return "view_custom_orders";
  if (lower.startsWith("/product/") || lower.startsWith("/products/")) return "view_product";
  if (lower.startsWith("/category") || lower.startsWith("/animal") || lower.startsWith("/god-figure") || lower.startsWith("/utility-decor")) return "view_category";
  if (lower.startsWith("/inquiry-cart") || lower.startsWith("/cart")) return "view_cart";
  if (lower.startsWith("/wishlist")) return "view_wishlist";
  if (lower.startsWith("/contact-us") || lower.startsWith("/contact")) return "view_contact";
  if (lower.startsWith("/productinquiry")) return "inquiry_form";
  if (lower.startsWith("/login")) return "login";
  if (lower.startsWith("/signup")) return "signup";
  return "page_view";
}

export default function CustomerActivityTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const lastTrackedPath = useRef("");
  const observedSections = useRef(new Set());
  const prevCartLen = useRef(-1);
  const prevWishlistLen = useRef(-1);

  const trackEvent = (action = "page_view", extraMeta = {}, customPage = null, customTitle = null) => {
    if (typeof window === "undefined") return;
    if (pathname?.startsWith("/admin")) return; // Never track admin routes

    const sessionId = getSessionId();
    const userEmail = getUserEmail();
    const fullPath = customPage || (pathname + (searchParams?.toString() ? `?${searchParams.toString()}` : ""));
    const title = customTitle || formatPageTitle(pathname, searchParams);

    const currentCart = getCartSnapshot();
    const currentWishlist = getWishlistSnapshot();

    const payload = {
      sessionId,
      userEmail,
      page: fullPath,
      title,
      action,
      metadata: extraMeta,
      cart: currentCart,
      wishlist: currentWishlist,
    };

    try {
      fetch("/api/activity/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        keepalive: true,
      }).catch(() => {});
    } catch {}
  };

  // 1. Track every page route change immediately
  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin")) return;

    const fullPath = pathname + (searchParams?.toString() ? `?${searchParams.toString()}` : "");
    if (lastTrackedPath.current === fullPath) return;
    lastTrackedPath.current = fullPath;

    const searchQ = searchParams?.get("q") || searchParams?.get("search");
    const extraMeta = searchQ ? { searchKeyword: searchQ } : {};

    // Track immediately
    trackEvent(searchQ ? "search" : getActionType(pathname), extraMeta);
  }, [pathname, searchParams]);

  // 2. Track in-page section scrolling
  useEffect(() => {
    if (typeof window === "undefined" || !pathname || pathname.startsWith("/admin")) return;

    const targetSectionIds = [
      "craftsmanship",
      "collections",
      "manufacturing",
      "testimonials",
      "contact",
      "why-choose-us",
      "hero",
    ];

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.4) {
            const id = entry.target.id;
            if (id && !observedSections.current.has(id)) {
              observedSections.current.add(id);

              const sectionName = id
                .replace(/-/g, " ")
                .replace(/\b\w/g, (c) => c.toUpperCase());

              trackEvent(
                "view_section",
                { sectionId: id },
                `${pathname}#${id}`,
                `Explored Section: ${sectionName}`
              );
            }
          }
        });
      },
      { threshold: 0.4 }
    );

    const elementsToObserve = targetSectionIds
      .map((id) => document.getElementById(id))
      .filter(Boolean);

    elementsToObserve.forEach((el) => observer.observe(el));

    return () => {
      observer.disconnect();
    };
  }, [pathname]);

  // 3. Heartbeat every 40s
  useEffect(() => {
    if (typeof window === "undefined" || !pathname || pathname.startsWith("/admin")) return;

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        trackEvent("heartbeat");
      }
    }, 40000);

    return () => clearInterval(interval);
  }, [pathname]);

  // 4. Live Zustand Store Subscriptions & Storage Watcher (Cart & Wishlist Realtime Sync)
  useEffect(() => {
    if (typeof window === "undefined" || pathname?.startsWith("/admin")) return;

    // Direct subscription to Cart Store changes in active tab
    const unsubCart = useInquiryCartStore.subscribe((state) => {
      const cart = Array.isArray(state?.cart) ? state.cart : [];
      if (prevCartLen.current !== cart.length) {
        prevCartLen.current = cart.length;
        trackEvent(
          "add_to_cart",
          { note: `Cart updated: ${cart.length} item(s)`, cartCount: cart.length }
        );
      }
    });

    // Direct subscription to Wishlist Store changes in active tab
    const unsubWishlist = useWishlistStore.subscribe((state) => {
      const wishlist = Array.isArray(state?.wishlist) ? state.wishlist : [];
      if (prevWishlistLen.current !== wishlist.length) {
        prevWishlistLen.current = wishlist.length;
        trackEvent(
          "view_wishlist",
          { note: `Wishlist updated: ${wishlist.length} item(s)`, wishlistCount: wishlist.length }
        );
      }
    });

    // Cross-tab storage change handler
    const handleStorageChange = (e) => {
      if (e.key === "inquiry_cart_store" || e.key === "wishlist_store" || e.key === "userEmail") {
        trackEvent("add_to_cart", { note: `Storage updated (${e.key})` });
      }
    };

    // Tab focus handler (e.g. user returns to the tab)
    const handleFocus = () => {
      const cart = getCartSnapshot();
      const wishlist = getWishlistSnapshot();
      if (cart.length !== prevCartLen.current || wishlist.length !== prevWishlistLen.current) {
        prevCartLen.current = cart.length;
        prevWishlistLen.current = wishlist.length;
        trackEvent("heartbeat");
      }
    };

    window.addEventListener("storage", handleStorageChange);
    window.addEventListener("focus", handleFocus);

    // Initial check
    prevCartLen.current = getCartSnapshot().length;
    prevWishlistLen.current = getWishlistSnapshot().length;

    return () => {
      unsubCart();
      unsubWishlist();
      window.removeEventListener("storage", handleStorageChange);
      window.removeEventListener("focus", handleFocus);
    };
  }, [pathname]);

  return null;
}
