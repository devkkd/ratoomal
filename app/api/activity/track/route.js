import { NextResponse } from "next/server";
import mongoose from "mongoose";
import connectDB from "@/lib/db";
import CustomerActivity from "@/models/CustomerActivity";
import User from "@/models/User";
import Product from "@/models/Product";

export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    await connectDB();

    const body = await request.json();
    const {
      sessionId,
      userEmail,
      page = "/",
      title = "",
      action = "page_view",
      metadata = {},
      cart = [],
      wishlist = [],
    } = body;

    if (!sessionId) {
      return NextResponse.json({ success: false, error: "sessionId is required" }, { status: 400 });
    }

    // Determine client IP and user agent
    const forwarded = request.headers.get("x-forwarded-for");
    const ip = forwarded ? forwarded.split(",")[0].trim() : (request.headers.get("x-real-ip") || "");
    const userAgent = request.headers.get("user-agent") || "";
    const isMobile = /mobile|iphone|android|ipad/i.test(userAgent);
    const device = isMobile ? "mobile" : "desktop";

    const cleanEmail = (userEmail || "").trim().toLowerCase();

    // Look for existing session or recent session for this user within 24 hours
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    let activity = await CustomerActivity.findOne({
      $or: [
        { sessionId },
        ...(cleanEmail ? [{ userEmail: cleanEmail, lastActiveAt: { $gte: twentyFourHoursAgo } }] : [])
      ]
    }).sort({ lastActiveAt: -1 });

    if (!activity) {
      activity = new CustomerActivity({
        sessionId,
        userEmail: cleanEmail,
        ip,
        userAgent,
        device,
        sessionStartedAt: new Date(),
        lastActiveAt: new Date(),
        isOnline: true,
        currentPage: page,
        journey: [],
      });
    }

    // If userEmail is provided and user is not linked, link to User document
    if (cleanEmail) {
      activity.userEmail = cleanEmail;
      if (!activity.user) {
        const userDoc = await User.findOne({
          $or: [
            { businessEmail: cleanEmail },
            { email: cleanEmail }
          ]
        }).select("_id");
        if (userDoc) {
          activity.user = userDoc._id;
          CustomerActivity.updateMany(
            { sessionId, user: null },
            { $set: { user: userDoc._id, userEmail: cleanEmail } }
          ).catch(() => {});
        }
      }
    }

    activity.lastActiveAt = new Date();
    activity.isOnline = true;
    activity.currentPage = page;
    if (ip && !activity.ip) activity.ip = ip;
    if (userAgent && !activity.userAgent) activity.userAgent = userAgent;

    // 1. Update cart snapshot if sent
    if (Array.isArray(cart)) {
      if (cart.length > 0) {
        const productIds = cart
          .map((i) => i.productId || i.id || i._id)
          .filter((id) => id && mongoose.Types.ObjectId.isValid(id));

        let productMap = {};
        if (productIds.length > 0) {
          const dbProducts = await Product.find({ _id: { $in: productIds } })
            .select("name code thumbnail images price")
            .lean();
          dbProducts.forEach((p) => {
            productMap[p._id.toString()] = p;
          });
        }

        activity.currentCart = cart.map((item) => {
          const pid = (item.productId || item.id || item._id)?.toString();
          const dbProd = productMap[pid] || {};
          const fallbackImg = dbProd.thumbnail || (Array.isArray(dbProd.images) ? dbProd.images[0] : "") || "";

          return {
            id: item.id || item._id || pid,
            productId: pid,
            name: item.name || dbProd.name || "Handicraft Product",
            code: item.code || dbProd.code || "N/A",
            price: Number(item.price) || Number(dbProd.price) || 0,
            quantity: Number(item.quantity) || 1,
            selectedSizes: Array.isArray(item.selectedSizes)
              ? item.selectedSizes
              : item.size
              ? [item.size]
              : [],
            thumbnail: item.thumbnail || item.image || item.img || fallbackImg,
            addedAt: item.addedAt ? new Date(item.addedAt) : new Date(),
          };
        });
        activity.cartCount = activity.currentCart.length;
      } else {
        activity.currentCart = [];
        activity.cartCount = 0;
      }
    }

    // 2. Update wishlist snapshot if sent
    if (Array.isArray(wishlist)) {
      const validIds = wishlist
        .map((w) => (typeof w === "string" ? w : (w.productId || w._id)))
        .filter((id) => id && mongoose.Types.ObjectId.isValid(id));

      if (validIds.length > 0) {
        const products = await Product.find({ _id: { $in: validIds } })
          .select("name code thumbnail images price")
          .lean();

        activity.currentWishlist = products.map((p) => ({
          productId: p._id.toString(),
          name: p.name || "",
          code: p.code || "",
          price: Number(p.price) || 0,
          thumbnail: p.thumbnail || (Array.isArray(p.images) ? p.images[0] : ""),
          addedAt: new Date(),
        }));
        activity.wishlistCount = activity.currentWishlist.length;
      } else {
        activity.currentWishlist = [];
        activity.wishlistCount = 0;
      }
    }

    // 3. Add navigation step if not a simple heartbeat
    if (action !== "heartbeat") {
      const step = {
        page,
        title: title || page,
        action,
        metadata,
        timestamp: new Date(),
      };

      // Avoid duplicating the exact same page view within 2 seconds
      const lastStep = activity.journey[activity.journey.length - 1];
      const isDuplicate =
        lastStep &&
        lastStep.page === page &&
        lastStep.action === action &&
        (new Date() - new Date(lastStep.timestamp)) < 2000;

      if (!isDuplicate) {
        activity.journey.push(step);
        // Keep latest 100 navigation steps
        if (activity.journey.length > 100) {
          activity.journey = activity.journey.slice(-100);
        }
      }
    }

    await activity.save();

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Activity tracking error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
