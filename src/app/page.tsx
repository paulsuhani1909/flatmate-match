"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function Home() {
  const router = useRouter();
  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => router.replace(data.user ? "/discover" : "/login"));
  }, [router]);
  return <main className="p-5 font-bold">Loading...</main>;
}
