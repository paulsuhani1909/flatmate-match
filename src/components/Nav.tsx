"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const tabs = [
  ["/discover", "DISCOVER"],
  ["/matches", "MATCHES"],
  ["/profile", "YOU"],
];
const ring = "focus-visible:outline-2 focus-visible:outline-signal";

export default function Nav() {
  const path = usePathname();
  const router = useRouter();
  const [admin, setAdmin] = useState(false);

  // Re-check on every page change, so it updates after logging in or out
  useEffect(() => {
    createClient().rpc("is_admin").then(({ data }) => setAdmin(data === true));
  }, [path]);

  if (path === "/login" || path === "/") return null;

  async function out() {
    await createClient().auth.signOut();
    router.push("/login");
  }

  return (
    <nav className="fixed inset-x-0 bottom-0 z-10 border-t-[3px] border-black bg-white">
      <div className="mx-auto flex max-w-md justify-around pb-5 pt-3 text-xs font-extrabold tracking-wider">
        {(admin ? [...tabs, ["/admin", "ADMIN"]] : tabs).map(([href, label]) => (
          <Link key={href} href={href} className={`px-2 py-2 ${path.startsWith(href) ? "text-signal" : ""} ${ring}`}>
            {label}
          </Link>
        ))}
        <button onClick={out} className={`px-2 py-2 ${ring}`}>
          LOG OUT
        </button>
      </div>
    </nav>
  );
}
