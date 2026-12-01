import { NextResponse } from "next/server";
import mongoose from "mongoose";
import connectDB from "@/lib/db";
import User from "@/models/User";
import CustomerActivity from "@/models/CustomerActivity";
import Inquiry from "@/models/Inquiry";
import Wishlist from "@/models/Wishlist";
import CustomOrder from "@/models/CustomOrder";
import { adminAuth } from "@/app/api/admin/middleware/adminAuth";

export const dynamic = "force-dynamic";

export async function GET(request, context) {
  try {
    const authResult = await adminAuth();
    if (authResult.error) {
      return authResult.error;
    }

    await connectDB();

    const { id } = await context.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, error: "Invalid customer ID" }, { status: 400 });
    }

    const customer = await User.findById(id).select("-password");
    if (!customer) {
      return NextResponse.json({ success: false, error: "Customer not found" }, { status: 404 });
    }

    const cleanEmail = (customer.businessEmail || "").toLowerCase().trim();

    // 1. Fetch all customer activity sessions (sorted newest first)
    const activities = await CustomerActivity.find({
      $or: [
        { user: customer._id },
        ...(cleanEmail ? [{ userEmail: cleanEmail }] : [])
      ]
    }).sort({ lastActiveAt: -1 }).limit(30);

    const latest = activities[0] || null;

    // A customer is considered "Online Now" if active within the last 3 minutes
    const threeMinutesAgo = new Date(Date.now() - 3 * 60 * 1000);
    const isOnline = Boolean(latest && new Date(latest.lastActiveAt) >= threeMinutesAgo);

    // 2. Fetch all historical Inquiries by this customer
    const inquiries = await Inquiry.find({
      $or: [
        { user: customer._id },
        ...(cleanEmail ? [{ "contactInfo.email": cleanEmail }] : [])
      ]
    })
      .populate("product", "name code thumbnail")
      .sort({ createdAt: -1 })
      .lean();

    // 3. Fetch all Wishlist items from DB
    const wishlists = await Wishlist.find({ user: customer._id })
      .populate("product", "name code thumbnail price")
      .sort({ createdAt: -1 })
      .lean();

    // 4. Consolidate Wishlist from DB and recent sessions
    const wishlistMap = new Map();

    // Add from DB Wishlist collection
    wishlists.forEach((w) => {
      if (w.product) {
        const pid = (w.product._id || w.product).toString();
        wishlistMap.set(pid, {
          _id: pid,
          productId: pid,
          product: {
            _id: pid,
            name: w.product.name || "Handicraft Product",
            code: w.product.code || "N/A",
            price: Number(w.product.price) || 0,
            thumbnail: w.product.thumbnail || (Array.isArray(w.product.images) ? w.product.images[0] : "") || "",
          },
          name: w.product.name || "Handicraft Product",
          code: w.product.code || "N/A",
          price: Number(w.product.price) || 0,
          thumbnail: w.product.thumbnail || (Array.isArray(w.product.images) ? w.product.images[0] : "") || "",
          addedAt: w.createdAt || new Date(),
        });
      }
    });

    // Add from session activities' currentWishlist
    activities.forEach((sess) => {
      if (Array.isArray(sess.currentWishlist)) {
        sess.currentWishlist.forEach((item) => {
          const pid = (item.productId || item._id)?.toString();
          if (pid && !wishlistMap.has(pid)) {
            wishlistMap.set(pid, {
              _id: pid,
              productId: pid,
              product: {
                _id: pid,
                name: item.name || "Handicraft Product",
                code: item.code || "N/A",
                price: Number(item.price) || 0,
                thumbnail: item.thumbnail || "",
              },
              name: item.name || "Handicraft Product",
              code: item.code || "N/A",
              price: Number(item.price) || 0,
              thumbnail: item.thumbnail || "",
              addedAt: item.addedAt || sess.lastActiveAt || new Date(),
            });
          }
        });
      }
    });

    const consolidatedWishlist = Array.from(wishlistMap.values());

    // 5. Determine active cart items (latest session or recent active cart)
    let activeCart =
      latest && Array.isArray(latest.currentCart) && latest.currentCart.length > 0
        ? latest.currentCart
        : [];

    if (activeCart.length === 0) {
      const sessionWithCart = activities.find(
        (s) => Array.isArray(s.currentCart) && s.currentCart.length > 0
      );
      if (sessionWithCart) {
        activeCart = sessionWithCart.currentCart;
      }
    }

    // 6. Fetch Custom Orders
    const customOrders = await CustomOrder.find({
      $or: [
        { user: customer._id },
        ...(cleanEmail ? [{ email: cleanEmail }] : [])
      ]
    }).sort({ createdAt: -1 }).lean();

    // Format historical sessions list
    const sessions = activities.map((s, index) => {
      const steps = Array.isArray(s.journey) ? s.journey : [];
      // Sort steps newest first
      const sortedSteps = [...steps].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

      return {
        id: s._id || s.sessionId,
        sessionIndex: activities.length - index,
        startedAt: s.sessionStartedAt || s.createdAt,
        lastActiveAt: s.lastActiveAt,
        device: s.device || "desktop",
        ip: s.ip || "N/A",
        currentPage: s.currentPage || "/",
        pagesCount: sortedSteps.length,
        cartCount: s.cartCount || (s.currentCart ? s.currentCart.length : 0),
        cartItems: s.currentCart || [],
        wishlistCount: s.wishlistCount || (s.currentWishlist ? s.currentWishlist.length : 0),
        journey: sortedSteps,
      };
    });

    // Consolidate all navigation steps across all visits
    let consolidatedJourney = [];
    activities.forEach(session => {
      if (Array.isArray(session.journey)) {
        consolidatedJourney.push(...session.journey);
      }
    });

    // Add Inquiries into the journey timeline
    inquiries.forEach(inq => {
      consolidatedJourney.push({
        page: "/inquiry",
        title: `Submitted Inquiry (${inq.inquiryType || "General"})`,
        action: "inquiry_submit",
        metadata: {
          inquiryId: inq._id,
          totalProducts: inq.totalProducts || 1,
          productName: inq.product?.name || "Multiple items",
        },
        timestamp: inq.createdAt,
      });
    });

    // Add Wishlist additions into the journey timeline
    consolidatedWishlist.forEach((w) => {
      consolidatedJourney.push({
        page: `/products`,
        title: `Saved "${w.name || w.product?.name}" to Wishlist`,
        action: "view_wishlist",
        metadata: { productCode: w.code || w.product?.code },
        timestamp: w.addedAt,
      });
    });

    // Sort complete journey newest first
    consolidatedJourney.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    return NextResponse.json({
      success: true,
      customer: {
        id: customer._id,
        contactName: customer.contactName,
        companyName: customer.companyName,
        email: customer.businessEmail,
        phone: customer.phone,
        status: customer.status,
      },
      activity: {
        isOnline,
        lastActiveAt: latest?.lastActiveAt || null,
        sessionStartedAt: latest?.sessionStartedAt || null,
        currentPage: latest?.currentPage || "N/A",
        device: latest?.device || "desktop",
        ip: latest?.ip || "N/A",
        currentCart: activeCart,
        cartCount: activeCart.length,
        totalSessions: activities.length,
        totalInquiries: inquiries.length,
        totalWishlist: consolidatedWishlist.length,
        sessions,
        journey: consolidatedJourney.slice(0, 100), // Latest 100 touchpoints
        inquiries,
        wishlist: consolidatedWishlist,
        customOrders,
      }
    });

  } catch (error) {
    console.error("Error fetching customer activity:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
