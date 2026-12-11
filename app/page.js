"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";

export default function HomePage() {
  const { userProfile, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!userProfile) {
      router.replace("/login");
    } else {
      router.replace("/tender");
    }
  }, [loading, userProfile, router]);

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center">
      <LoadingSpinner label="Loading application..." />
    </div>
  );
}
