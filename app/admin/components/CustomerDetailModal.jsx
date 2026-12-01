'use client';

import { Fragment, useState, useEffect, useCallback } from 'react';
import { Dialog, Transition } from '@headlessui/react';
import {
  XMarkIcon,
  CheckCircleIcon,
  ArrowPathIcon,
  ShoppingCartIcon,
  GlobeAltIcon,
  ClockIcon,
  DevicePhoneMobileIcon,
  ComputerDesktopIcon,
  EyeIcon,
  CalendarDaysIcon,
  DocumentTextIcon,
  HeartIcon,
  SparklesIcon,
  ChevronDownIcon,
  ChevronUpIcon
} from '@heroicons/react/24/outline';
import { format, parseISO, formatDistanceToNow } from 'date-fns';
import api from '@/lib/axios';

export default function CustomerDetailModal({
  customer,
  isOpen,
  onClose,
  onReview,
  initialTab = 'details',
}) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [activityView, setActivityView] = useState('sessions'); // 'sessions' | 'timeline' | 'cart' | 'wishlist' | 'inquiries'
  const [activityData, setActivityData] = useState(null);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState(null);
  const [expandedSessions, setExpandedSessions] = useState({});
  const [lastRefreshedAt, setLastRefreshedAt] = useState(null);

  // Sync initial tab when modal opens
  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab || 'details');
      setExpandedSessions({});
    }
  }, [isOpen, initialTab]);

  // Reusable function to fetch customer activity
  const fetchActivity = useCallback(async () => {
    if (!customer?._id) return;
    setActivityLoading(true);
    setActivityError(null);
    try {
      const { data } = await api.get(`/api/admin/customers/${customer._id}/activity`);
      if (data.success) {
        setActivityData(data.activity);
        setLastRefreshedAt(new Date());
        if (data.activity.sessions?.[0]) {
          setExpandedSessions((prev) => ({
            ...prev,
            [data.activity.sessions[0].id]: true,
          }));
        }
      } else {
        setActivityError(data.error || 'Failed to load activity');
      }
    } catch (err) {
      console.error('Error fetching customer activity:', err);
      setActivityError(err.response?.data?.error || err.message || 'Error loading activity');
    } finally {
      setActivityLoading(false);
    }
  }, [customer?._id]);

  // Fetch customer activity when activity tab is active
  useEffect(() => {
    if (!isOpen || !customer?._id) return;
    fetchActivity();
  }, [isOpen, customer?._id, activeTab, fetchActivity]);

  if (!customer) return null;

  const isOnline = Boolean(activityData?.isOnline);

  const toggleSession = (sessionId) => {
    setExpandedSessions(prev => ({
      ...prev,
      [sessionId]: !prev[sessionId]
    }));
  };

  const getActionBadge = (action) => {
    switch (action) {
      case 'view_custom_orders':
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-pink-100 text-pink-800">Custom Orders</span>;
      case 'view_section':
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-cyan-100 text-cyan-800">Section Explored</span>;
      case 'view_product':
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-purple-100 text-purple-800">Product View</span>;
      case 'view_category':
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-100 text-amber-800">Category View</span>;
      case 'view_cart':
      case 'add_to_cart':
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 text-emerald-800">Cart Action</span>;
      case 'view_wishlist':
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-100 text-rose-800">Wishlist</span>;
      case 'view_contact':
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 text-emerald-800">Contact Us</span>;
      case 'view_about':
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-sky-100 text-sky-800">About Us</span>;
      case 'view_blog':
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-violet-100 text-violet-800">Blog</span>;
      case 'view_exhibitions':
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-100 text-amber-800">Exhibitions</span>;
      case 'inquiry_form':
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-teal-100 text-teal-800">Inquiry Form</span>;
      case 'login':
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-100 text-blue-800">Login</span>;
      case 'signup':
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-100 text-blue-800">Signup</span>;
      case 'inquiry_submit':
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-100 text-rose-800">Inquiry Sent</span>;
      case 'search':
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-100 text-indigo-800">Search Query</span>;
      default:
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-gray-100 text-gray-700">Page Visit</span>;
    }
  };

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as="div" className="relative z-50" onClose={onClose}>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-300"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-200"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" />
        </Transition.Child>

        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-3 sm:p-4">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-300"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-200"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <Dialog.Panel className="w-full max-w-4xl transform overflow-hidden rounded-2xl bg-white p-5 sm:p-6 shadow-2xl transition-all">
                {/* Header */}
                <div className="flex items-start justify-between pb-4 border-b border-gray-100">
                  <div>
                    <div className="flex items-center gap-2">
                      <Dialog.Title className="text-xl font-bold text-gray-900">
                        {customer.contactName || customer.companyName}
                      </Dialog.Title>
                      {/* Live Online Badge */}
                      {isOnline ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                          Online Now
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600">
                          <span className="w-1.5 h-1.5 rounded-full bg-gray-400" />
                          Offline
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-500 mt-1">
                      {customer.companyName} &bull; {customer.businessEmail} &bull; {customer.phone}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={fetchActivity}
                      disabled={activityLoading}
                      title="Refresh Customer Activity"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 shadow-sm transition-all disabled:opacity-50"
                    >
                      <ArrowPathIcon className={`w-3.5 h-3.5 ${activityLoading ? 'animate-spin text-[#C08237]' : 'text-gray-500'}`} />
                      <span>{activityLoading ? 'Refreshing...' : 'Refresh'}</span>
                    </button>
                    <button
                      onClick={onClose}
                      className="p-2 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition-colors"
                    >
                      <XMarkIcon className="h-5 w-5" />
                    </button>
                  </div>
                </div>

                {/* Main Tabs */}
                <div className="flex border-b border-gray-200 mt-3">
                  <button
                    onClick={() => setActiveTab('details')}
                    className={`py-2.5 px-4 text-sm font-semibold border-b-2 transition-all flex items-center gap-2 ${
                      activeTab === 'details'
                        ? 'border-[#C08237] text-[#C08237]'
                        : 'border-transparent text-gray-500 hover:text-gray-700'
                    }`}
                  >
                    Company & Account Details
                  </button>

                  <button
                    onClick={() => setActiveTab('activity')}
                    className={`py-2.5 px-4 text-sm font-semibold border-b-2 transition-all flex items-center gap-2 ${
                      activeTab === 'activity'
                        ? 'border-[#C08237] text-[#C08237]'
                        : 'border-transparent text-gray-500 hover:text-gray-700'
                    }`}
                  >
                    <GlobeAltIcon className="w-4 h-4" />
                    All-Time Visits & Navigation Journey
                    {isOnline && (
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                    )}
                    {activityData?.cartCount > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-100 text-amber-800 font-bold">
                        {activityData.cartCount} in cart
                      </span>
                    )}
                  </button>
                </div>

                {/* TAB 1: COMPANY & PROFILE DETAILS */}
                {activeTab === 'details' && (
                  <div className="mt-6 space-y-6 max-h-[68vh] overflow-y-auto pr-1">
                    {/* Company Information */}
                    <div>
                      <h3 className="text-sm font-semibold text-gray-900 mb-3 uppercase tracking-wider text-xs">
                        Company Information
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-gray-50 p-4 rounded-xl border border-gray-100">
                        <div>
                          <label className="text-xs text-gray-500">Company Name</label>
                          <p className="text-sm font-medium text-gray-900">{customer.companyName || 'N/A'}</p>
                        </div>
                        <div>
                          <label className="text-xs text-gray-500">Business Type</label>
                          <p className="text-sm font-medium text-gray-900">{customer.businessType || 'N/A'}</p>
                        </div>
                        <div>
                          <label className="text-xs text-gray-500">Purpose</label>
                          <p className="text-sm font-medium text-gray-900">{customer.purpose || 'N/A'}</p>
                        </div>
                        <div>
                          <label className="text-xs text-gray-500">Registration Date</label>
                          <p className="text-sm font-medium text-gray-900">
                            {customer.createdAt ? format(parseISO(customer.createdAt), 'PPpp') : 'N/A'}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Contact Information */}
                    <div>
                      <h3 className="text-sm font-semibold text-gray-900 mb-3 uppercase tracking-wider text-xs">
                        Contact Information
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-gray-50 p-4 rounded-xl border border-gray-100">
                        <div>
                          <label className="text-xs text-gray-500">Contact Person</label>
                          <p className="text-sm font-medium text-gray-900">{customer.contactName || 'N/A'}</p>
                        </div>
                        <div>
                          <label className="text-xs text-gray-500">Business Email</label>
                          <p className="text-sm font-medium text-gray-900">{customer.businessEmail || 'N/A'}</p>
                        </div>
                        <div>
                          <label className="text-xs text-gray-500">Phone</label>
                          <p className="text-sm font-medium text-gray-900">{customer.phone || 'N/A'}</p>
                        </div>
                        <div>
                          <label className="text-xs text-gray-500">Country</label>
                          <p className="text-sm font-medium text-gray-900">{customer.country || 'N/A'}</p>
                        </div>
                      </div>
                    </div>

                    {/* Verification Document */}
                    {customer.verificationImage && (
                      <div>
                        <h3 className="text-sm font-semibold text-gray-900 mb-3 uppercase tracking-wider text-xs">
                          Verification Proof ({customer.verificationProof || 'Document'})
                        </h3>
                        <div className="border border-gray-200 rounded-xl p-4 bg-gray-50">
                          <div className="bg-white rounded-lg overflow-hidden flex items-center justify-center h-48 border border-gray-200 mb-3">
                            <img
                              src={customer.verificationImage}
                              alt="Verification Proof"
                              className="h-full w-full object-contain"
                            />
                          </div>
                          <div className="flex gap-2">
                            <a
                              href={customer.verificationImage}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex-1 text-center py-2 text-xs font-semibold bg-[#C08237] text-white rounded-lg hover:bg-[#A56B2C] transition-all"
                            >
                              View Original
                            </a>
                            <a
                              href={customer.verificationImage}
                              download
                              className="flex-1 text-center py-2 text-xs font-semibold border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 transition-all"
                            >
                              Download
                            </a>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Account Approval Status */}
                    <div className="bg-gray-50 rounded-xl p-4 border border-gray-200 flex items-center justify-between">
                      <div>
                        <p className="text-xs text-gray-500">Approval Status</p>
                        <p className="text-sm font-bold text-gray-900 capitalize mt-0.5">{customer.status}</p>
                      </div>
                      {customer.status === 'pending' && (
                        <button
                          onClick={onReview}
                          className="px-4 py-2 bg-[#C08237] hover:bg-[#A56B2C] text-white text-xs font-semibold rounded-lg transition-all shadow-sm"
                        >
                          Review Application
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 2: LIVE & HISTORICAL NAVIGATION JOURNEY */}
                {activeTab === 'activity' && (
                  <div className="mt-4 space-y-4 max-h-[68vh] overflow-y-auto pr-1">
                    {activityLoading ? (
                      <div className="py-20 text-center">
                        <ArrowPathIcon className="w-8 h-8 mx-auto text-[#C08237] animate-spin" />
                        <p className="text-sm text-gray-500 mt-2 font-medium">Fetching complete customer visit history...</p>
                      </div>
                    ) : activityError ? (
                      <div className="p-4 rounded-xl bg-red-50 text-red-700 text-sm">
                        {activityError}
                      </div>
                    ) : (
                      <>
                        {/* Top Stats Overview */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          {/* Live Status Card */}
                          <div className={`p-3.5 rounded-xl border ${
                            isOnline ? 'bg-emerald-50/70 border-emerald-200' : 'bg-gray-50 border-gray-200'
                          }`}>
                            <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">Live Status</p>
                            <div className="flex items-center gap-1.5 mt-1">
                              <span className={`w-2.5 h-2.5 rounded-full ${isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-gray-400'}`} />
                              <span className="text-sm font-bold text-gray-900">
                                {isOnline ? 'Online Now' : 'Offline'}
                              </span>
                            </div>
                            <p className="text-[11px] text-gray-500 mt-0.5 truncate">
                              {activityData?.lastActiveAt
                                ? `${formatDistanceToNow(new Date(activityData.lastActiveAt))} ago`
                                : 'No visits'}
                            </p>
                          </div>

                          {/* Total Visits / Sessions */}
                          <div className="p-3.5 rounded-xl border border-gray-200 bg-gray-50">
                            <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">Total Visits</p>
                            <p className="text-base font-bold text-gray-900 mt-1">
                              {activityData?.totalSessions || 0} Visit{activityData?.totalSessions !== 1 ? 's' : ''}
                            </p>
                            <p className="text-[11px] text-gray-500 mt-0.5">
                              Device: <span className="capitalize">{activityData?.device || 'Desktop'}</span>
                            </p>
                          </div>

                          {/* Cart Items */}
                          <div className="p-3.5 rounded-xl border border-gray-200 bg-gray-50">
                            <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">Currently In Cart</p>
                            <p className="text-base font-bold text-amber-700 mt-1">
                              {activityData?.cartCount || 0} Products
                            </p>
                            <p className="text-[11px] text-gray-500 mt-0.5">Inquiry Cart</p>
                          </div>

                          {/* Inquiries & Wishlist */}
                          <div className="p-3.5 rounded-xl border border-gray-200 bg-gray-50">
                            <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">Inquiries & Wishlist</p>
                            <p className="text-base font-bold text-gray-900 mt-1">
                              {activityData?.totalInquiries || 0} Inq / {activityData?.totalWishlist || 0} Saved
                            </p>
                            <p className="text-[11px] text-gray-500 mt-0.5">All-time touchpoints</p>
                          </div>
                        </div>

                        {/* Sub Navigation Views */}
                        <div className="flex items-center justify-between border-b border-gray-200 pb-2 pt-2">
                          <div className="flex flex-wrap items-center gap-1.5 bg-gray-100 p-1 rounded-xl text-xs font-semibold">
                            <button
                              onClick={() => setActivityView('sessions')}
                              className={`px-3 py-1.5 rounded-lg transition-all ${
                                activityView === 'sessions'
                                  ? 'bg-white text-gray-900 shadow-sm'
                                  : 'text-gray-600 hover:text-gray-900'
                              }`}
                            >
                              Visits by Date ({activityData?.sessions?.length || 0})
                            </button>
                            <button
                              onClick={() => setActivityView('timeline')}
                              className={`px-3 py-1.5 rounded-lg transition-all ${
                                activityView === 'timeline'
                                  ? 'bg-white text-gray-900 shadow-sm'
                                  : 'text-gray-600 hover:text-gray-900'
                              }`}
                            >
                              Full Journey ({activityData?.journey?.length || 0})
                            </button>
                            <button
                              onClick={() => setActivityView('cart')}
                              className={`px-3 py-1.5 rounded-lg transition-all ${
                                activityView === 'cart'
                                  ? 'bg-white text-gray-900 shadow-sm'
                                  : 'text-gray-600 hover:text-gray-900'
                              }`}
                            >
                              Inquiry Cart ({activityData?.cartCount || activityData?.currentCart?.length || 0})
                            </button>
                            <button
                              onClick={() => setActivityView('wishlist')}
                              className={`px-3 py-1.5 rounded-lg transition-all ${
                                activityView === 'wishlist'
                                  ? 'bg-white text-gray-900 shadow-sm'
                                  : 'text-gray-600 hover:text-gray-900'
                              }`}
                            >
                              Saved Wishlist ({activityData?.totalWishlist || activityData?.wishlist?.length || 0})
                            </button>
                            <button
                              onClick={() => setActivityView('inquiries')}
                              className={`px-3 py-1.5 rounded-lg transition-all ${
                                activityView === 'inquiries'
                                  ? 'bg-white text-gray-900 shadow-sm'
                                  : 'text-gray-600 hover:text-gray-900'
                              }`}
                            >
                              Past Inquiries ({activityData?.totalInquiries || 0})
                            </button>
                          </div>

                          {lastRefreshedAt && (
                            <span className="text-[11px] text-gray-400 font-mono hidden sm:inline">
                              Refreshed: {format(lastRefreshedAt, 'hh:mm:ss a')}
                            </span>
                          )}
                        </div>

                        {/* VIEW 1: SESSIONS BY DATE & TIME */}
                        {activityView === 'sessions' && (
                          <div className="space-y-3">
                            {activityData?.sessions && activityData.sessions.length > 0 ? (
                              activityData.sessions.map((sess) => {
                                const isExpanded = Boolean(expandedSessions[sess.id]);
                                return (
                                  <div
                                    key={sess.id}
                                    className="border border-gray-200 rounded-xl bg-white overflow-hidden shadow-sm transition-all"
                                  >
                                    {/* Session Header Card */}
                                    <div
                                      onClick={() => toggleSession(sess.id)}
                                      className="p-4 flex items-center justify-between cursor-pointer hover:bg-gray-50/80 transition-colors"
                                    >
                                      <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-[#C08237] shrink-0 font-bold text-xs">
                                          #{sess.sessionIndex}
                                        </div>
                                        <div>
                                          <div className="flex items-center gap-2">
                                            <p className="text-sm font-bold text-gray-900">
                                              {sess.startedAt
                                                ? format(new Date(sess.startedAt), 'EEEE, dd MMM yyyy')
                                                : 'Visit Session'}
                                            </p>
                                            <span className="text-xs text-gray-400 font-mono">
                                              {sess.startedAt ? format(new Date(sess.startedAt), 'hh:mm a') : ''}
                                            </span>
                                          </div>
                                          <p className="text-xs text-gray-500 mt-0.5">
                                            {sess.pagesCount} pages/sections explored &bull; Device:{' '}
                                            <span className="capitalize font-medium text-gray-700">{sess.device}</span>
                                            {sess.cartCount > 0 && (
                                              <span className="ml-2 font-semibold text-amber-700">
                                                &bull; 🛒 {sess.cartCount} in cart
                                              </span>
                                            )}
                                          </p>
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-2">
                                        <span className="text-xs font-semibold text-[#C08237]">
                                          {isExpanded ? 'Hide Steps' : 'View Path'}
                                        </span>
                                        {isExpanded ? (
                                          <ChevronUpIcon className="w-4 h-4 text-gray-400" />
                                        ) : (
                                          <ChevronDownIcon className="w-4 h-4 text-gray-400" />
                                        )}
                                      </div>
                                    </div>

                                    {/* Expanded Step-by-Step Path */}
                                    {isExpanded && (
                                      <div className="p-4 bg-gray-50/50 border-t border-gray-100">
                                        <div className="relative pl-6 space-y-3 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-gray-200">
                                          {sess.journey && sess.journey.length > 0 ? (
                                            sess.journey.map((step, sIdx) => (
                                              <div key={sIdx} className="relative group">
                                                <div className="absolute -left-6 top-1.5 w-2.5 h-2.5 rounded-full bg-white border-2 border-[#C08237]" />
                                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                                                  <div className="flex items-center gap-2 flex-wrap">
                                                    {getActionBadge(step.action)}
                                                    <span className="font-mono text-xs font-semibold text-gray-800 bg-white px-2 py-0.5 rounded border border-gray-200">
                                                      {step.page}
                                                    </span>
                                                  </div>
                                                  <span className="text-[11px] text-gray-400 font-mono shrink-0">
                                                    {step.timestamp ? format(new Date(step.timestamp), 'hh:mm:ss a') : ''}
                                                  </span>
                                                </div>
                                                {step.title && step.title !== step.page && (
                                                  <p className="text-xs text-gray-600 mt-1 pl-0.5 font-medium">
                                                    {step.title}
                                                  </p>
                                                )}
                                              </div>
                                            ))
                                          ) : (
                                            <p className="text-xs text-gray-400 py-2">
                                              No detailed page steps recorded for this visit.
                                            </p>
                                          )}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })
                            ) : (
                              <div className="py-12 text-center text-xs text-gray-400 bg-white rounded-xl border border-gray-200">
                                No past visits recorded yet for this customer.
                              </div>
                            )}
                          </div>
                        )}

                        {/* VIEW 2: FULL ALL-TIME TIMELINE */}
                        {activityView === 'timeline' && (
                          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                            <div className="relative pl-6 space-y-4 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-gray-200">
                              {activityData?.journey && activityData.journey.length > 0 ? (
                                activityData.journey.map((step, idx) => (
                                  <div key={idx} className="relative group">
                                    <div className="absolute -left-6 top-1.5 w-2.5 h-2.5 rounded-full bg-white border-2 border-[#C08237]" />
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        {getActionBadge(step.action)}
                                        <span className="font-mono text-xs font-semibold text-gray-800 bg-gray-50 px-2 py-0.5 rounded border border-gray-200">
                                          {step.page}
                                        </span>
                                      </div>
                                      <span className="text-[11px] text-gray-400 font-mono shrink-0">
                                        {step.timestamp ? format(new Date(step.timestamp), 'dd MMM, hh:mm:ss a') : ''}
                                      </span>
                                    </div>
                                    {step.title && step.title !== step.page && (
                                      <p className="text-xs text-gray-600 mt-1 pl-0.5 font-medium">
                                        {step.title}
                                      </p>
                                    )}
                                  </div>
                                ))
                              ) : (
                                <div className="py-8 text-center text-xs text-gray-400">
                                  No navigation steps recorded yet.
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {/* VIEW 3: CURRENT CART ITEMS */}
                        {activityView === 'cart' && (
                          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                            <div className="flex items-center justify-between pb-3 border-b border-gray-100 mb-3">
                              <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                                <ShoppingCartIcon className="w-5 h-5 text-[#C08237]" />
                                Items Currently in Customer Inquiry Cart
                              </h3>
                              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
                                {activityData?.currentCart?.length || 0} Products
                              </span>
                            </div>

                            {activityData?.currentCart && activityData.currentCart.length > 0 ? (
                              <div className="divide-y divide-gray-100">
                                {activityData.currentCart.map((item, idx) => {
                                  const imgUrl = item.thumbnail || item.image || item.img;
                                  return (
                                    <div key={idx} className="py-3 flex items-center justify-between gap-3">
                                      <div className="flex items-center gap-3 min-w-0">
                                        {imgUrl ? (
                                          <img
                                            src={imgUrl}
                                            alt={item.name}
                                            className="w-12 h-12 object-cover rounded-lg border border-gray-200 shrink-0"
                                          />
                                        ) : (
                                          <div className="w-12 h-12 rounded-lg bg-gray-100 border border-gray-200 flex items-center justify-center text-gray-400 text-xs shrink-0">
                                            No img
                                          </div>
                                        )}
                                        <div className="min-w-0">
                                          <p className="text-sm font-semibold text-gray-900 truncate">
                                            {item.name || 'Handicraft Product'}
                                          </p>
                                          <p className="text-xs text-gray-500">
                                            Code: <span className="font-semibold text-gray-700">{item.code || 'N/A'}</span>
                                            {item.selectedSizes?.length > 0 && (
                                              <span className="ml-2">Sizes: {item.selectedSizes.join(', ')}</span>
                                            )}
                                          </p>
                                        </div>
                                      </div>

                                      <div className="text-right shrink-0">
                                        <span className="px-2.5 py-1 bg-amber-50 text-amber-800 border border-amber-200 rounded text-xs font-bold">
                                          Qty: {item.quantity || 1}
                                        </span>
                                        {item.price > 0 && (
                                          <p className="text-xs text-gray-600 mt-1 font-semibold">₹{item.price}</p>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="py-8 text-center text-xs text-gray-400">
                                Customer inquiry cart is currently empty.
                              </div>
                            )}
                          </div>
                        )}

                        {/* VIEW 4: SAVED WISHLIST ITEMS */}
                        {activityView === 'wishlist' && (
                          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                            <div className="flex items-center justify-between pb-3 border-b border-gray-100 mb-3">
                              <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                                <HeartIcon className="w-5 h-5 text-rose-500" />
                                Saved Products / Customer Wishlist
                              </h3>
                              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800">
                                {activityData?.wishlist?.length || 0} Saved
                              </span>
                            </div>

                            {activityData?.wishlist && activityData.wishlist.length > 0 ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {activityData.wishlist.map((w, idx) => {
                                  const thumb = w.thumbnail || w.product?.thumbnail || (Array.isArray(w.product?.images) ? w.product.images[0] : null);
                                  const name = w.name || w.product?.name || 'Saved Product';
                                  const code = w.code || w.product?.code || 'N/A';
                                  const price = w.price || w.product?.price;

                                  return (
                                    <div key={idx} className="p-3 rounded-xl border border-gray-100 bg-gray-50 flex items-center gap-3">
                                      {thumb ? (
                                        <img
                                          src={thumb}
                                          alt={name}
                                          className="w-12 h-12 object-cover rounded-lg border border-gray-200 shrink-0"
                                        />
                                      ) : (
                                        <div className="w-12 h-12 rounded-lg bg-gray-200 flex items-center justify-center text-gray-400 text-xs shrink-0">
                                          No img
                                        </div>
                                      )}
                                      <div className="min-w-0 flex-1">
                                        <p className="text-xs font-bold text-gray-900 truncate">
                                          {name}
                                        </p>
                                        <p className="text-[11px] text-gray-500 mt-0.5">
                                          Code: <span className="font-semibold text-gray-700">{code}</span>
                                        </p>
                                        {price > 0 && (
                                          <p className="text-[11px] font-bold text-[#C08237] mt-0.5">
                                            ₹{price}
                                          </p>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="py-8 text-center text-xs text-gray-400">
                                No products saved in wishlist by this customer yet.
                              </div>
                            )}
                          </div>
                        )}

                        {/* VIEW 5: PAST INQUIRIES */}
                        {activityView === 'inquiries' && (
                          <div className="space-y-4">
                            <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                              <h3 className="text-sm font-bold text-gray-900 mb-3 flex items-center gap-2">
                                <DocumentTextIcon className="w-4 h-4 text-indigo-600" />
                                Inquiries Submitted by Customer ({activityData?.inquiries?.length || 0})
                              </h3>
                              {activityData?.inquiries && activityData.inquiries.length > 0 ? (
                                <div className="divide-y divide-gray-100">
                                  {activityData.inquiries.map((inq) => (
                                    <div key={inq._id} className="py-3 flex items-center justify-between gap-3">
                                      <div>
                                        <p className="text-sm font-semibold text-gray-900 capitalize">
                                          {inq.inquiryType || 'General Cart Inquiry'} &bull; Status: <span className="text-amber-700">{inq.status || 'Pending'}</span>
                                        </p>
                                        <p className="text-xs text-gray-500 mt-0.5">
                                          Submitted: {format(new Date(inq.createdAt), 'dd MMM yyyy, hh:mm a')}
                                        </p>
                                        {inq.message && (
                                          <p className="text-xs text-gray-600 italic mt-1 bg-gray-50 p-2 rounded">
                                            &quot;{inq.message}&quot;
                                          </p>
                                        )}
                                      </div>
                                      <span className="px-2.5 py-1 rounded bg-indigo-50 text-indigo-700 text-xs font-bold shrink-0">
                                        {inq.totalQuantity || inq.totalProducts || 1} item(s)
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className="text-xs text-gray-400 py-4 text-center">No inquiries submitted yet.</p>
                              )}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}
