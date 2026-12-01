import { NextResponse } from 'next/server';
import User from '@/models/User';
import CustomerActivity from '@/models/CustomerActivity';
import connectDB from '@/lib/db';
import { adminAuth } from '../middleware/adminAuth';

export async function GET(request) {
  // Check admin authentication
  const authResult = await adminAuth();
  if (authResult.error) {
    return authResult.error;
  }

  try {
    await connectDB();
    
    // Get query parameters
    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get('page')) || 1;
    const limit = parseInt(searchParams.get('limit')) || 10;
    const search = searchParams.get('search') || '';
    const status = searchParams.get('status') || '';
    const sortBy = searchParams.get('sortBy') || 'createdAt';
    const sortOrder = searchParams.get('sortOrder') || 'desc';
    
    const skip = (page - 1) * limit;
    
    // Build query
    let query = { role: 'user' };
    
    // Search filter
    if (search) {
      query.$or = [
        { companyName: { $regex: search, $options: 'i' } },
        { contactName: { $regex: search, $options: 'i' } },
        { businessEmail: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } }
      ];
    }
    
    // Status filter
    if (status) {
      query.status = status;
    }
    
    // Get total count
    const total = await User.countDocuments(query);
    
    // Get customers with pagination and sorting
    const customers = await User.find(query)
      .select('-password') // Exclude password
      .sort({ [sortBy]: sortOrder === 'desc' ? -1 : 1 })
      .skip(skip)
      .limit(limit);

    // Attach real-time online status and navigation activity
    const threeMinutesAgo = new Date(Date.now() - 3 * 60 * 1000);
    const userIds = customers.map(c => c._id);
    const userEmails = customers.map(c => c.businessEmail?.toLowerCase()).filter(Boolean);

    const recentActivities = await CustomerActivity.find({
      $or: [
        { user: { $in: userIds } },
        { userEmail: { $in: userEmails } }
      ]
    }).sort({ lastActiveAt: -1 });

    const activityByUserId = new Map();
    const activityByEmail = new Map();

    recentActivities.forEach(act => {
      if (act.user && !activityByUserId.has(act.user.toString())) {
        activityByUserId.set(act.user.toString(), act);
      }
      if (act.userEmail && !activityByEmail.has(act.userEmail)) {
        activityByEmail.set(act.userEmail, act);
      }
    });

    const enrichedCustomers = customers.map(c => {
      const plain = c.toObject();
      const act = activityByUserId.get(c._id.toString()) || activityByEmail.get(c.businessEmail?.toLowerCase());
      const isOnline = Boolean(act && new Date(act.lastActiveAt) >= threeMinutesAgo);
      return {
        ...plain,
        isOnline,
        lastActiveAt: act?.lastActiveAt || null,
        sessionStartedAt: act?.sessionStartedAt || null,
        currentPage: act?.currentPage || null,
        cartCount: act?.cartCount || act?.currentCart?.length || 0,
      };
    });
    
    return NextResponse.json({
      success: true,
      data: enrichedCustomers,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    });
    
  } catch (error) {
    console.error('Error fetching customers:', error);
    console.error('Error details:', {
      message: error.message,
      stack: error.stack,
      name: error.name
    });
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}