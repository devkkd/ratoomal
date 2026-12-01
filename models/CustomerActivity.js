import mongoose from "mongoose";

const NavigationStepSchema = new mongoose.Schema(
  {
    page: { type: String, required: true },
    title: { type: String, default: "" },
    action: {
      type: String,
      default: "page_view",
    },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const CartItemSnapshotSchema = new mongoose.Schema(
  {
    id: String,
    productId: String,
    name: String,
    code: String,
    price: Number,
    quantity: Number,
    selectedSizes: [String],
    thumbnail: String,
    addedAt: Date,
  },
  { _id: false }
);

const WishlistItemSnapshotSchema = new mongoose.Schema(
  {
    productId: String,
    name: String,
    code: String,
    price: Number,
    thumbnail: String,
    addedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const CustomerActivitySchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    userEmail: {
      type: String,
      lowercase: true,
      trim: true,
      index: true,
      default: "",
    },
    sessionId: {
      type: String,
      required: true,
      index: true,
    },
    ip: { type: String, default: "" },
    userAgent: { type: String, default: "" },
    device: { type: String, default: "desktop" },
    sessionStartedAt: { type: Date, default: Date.now },
    lastActiveAt: { type: Date, default: Date.now, index: true },
    isOnline: { type: Boolean, default: true },
    currentPage: { type: String, default: "/" },
    currentCart: [CartItemSnapshotSchema],
    cartCount: { type: Number, default: 0 },
    currentWishlist: [WishlistItemSnapshotSchema],
    wishlistCount: { type: Number, default: 0 },
    journey: [NavigationStepSchema],
  },
  {
    timestamps: true,
  }
);

// Performance indexes
CustomerActivitySchema.index({ user: 1, lastActiveAt: -1 });
CustomerActivitySchema.index({ userEmail: 1, lastActiveAt: -1 });
CustomerActivitySchema.index({ lastActiveAt: -1 });

export default mongoose.models.CustomerActivity ||
  mongoose.model("CustomerActivity", CustomerActivitySchema);
