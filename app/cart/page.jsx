"use client";
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function CartPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/inquiry-cart');
  }, [router]);

  return (
    <div className="min-h-screen bg-[#FFF6EB] flex items-center justify-center">
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#C08237]"></div>
    </div>
  );
}
