"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { compat, type Prof } from "@/lib/compat";

type Row = { id: string; p: Prof; score: number };

export default function Matches() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      const sb = createClient();
      const { data: u } = await sb.auth.getUser();
      if (!u.user) return router.push("/login");
      const uid = u.user.id;
      const { data: mine } = await sb.from("profiles").select("*").eq("id", uid).maybeSingle();
      if (!mine) return router.push("/profile");
      const { data: ms } = await sb
        .from("matches").select("*").or(`user_a.eq.${uid},user_b.eq.${uid}`)
        .order("created_at", { ascending: false });
      const list = ms ?? [];
      const ids = list.map((m: { user_a: string; user_b: string }) => (m.user_a === uid ? m.user_b : m.user_a));
      const { data: ps } = ids.length ? await sb.from("profiles").select("*").in("id", ids) : { data: [] };
      const out: Row[] = [];
      for (const m of list) {
        const oid = m.user_a === uid ? m.user_b : m.user_a;
        const p = (ps ?? []).find((x: Prof) => x.id === oid) as Prof | undefined;
        if (p) out.push({ id: m.id, p, score: compat(mine as Prof, p).score });
      }
      setRows(out);
      setReady(true);
    })();
  }, [router]);

  if (!ready) return <main className="p-5 font-bold">Loading...</main>;

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-5 pt-6">
      <div className="flex justify-between border-b-[3px] border-black pb-1.5 text-xs font-bold">
        <span>FLATMATES</span>
        <span>03 / MATCHES</span>
      </div>
      <h1 className="mb-2 mt-4 text-5xl font-extrabold tracking-tight">Matches.</h1>
      {rows.length === 0 ? (
        <p className="mt-4 text-[15px]">No matches yet. Like someone in Discover who likes you back.</p>
      ) : (
        rows.map((r, i) => (
          <Link key={r.id} href={`/matches/${r.id}`}
            className="flex items-center gap-3 border-t border-black py-3.5 focus-visible:outline-2 focus-visible:outline-signal">
            <span className="w-8 text-sm font-extrabold text-signal">{String(i + 1).padStart(2, "0")}</span>
            <div className="flex-1">
              <div className="text-2xl font-extrabold leading-none">{r.p.name}, {r.p.age}</div>
              <div className="mt-1 text-xs font-bold tracking-wider">{r.p.area.toUpperCase()}</div>
            </div>
            <div className="text-[40px] font-extrabold leading-none tracking-tighter">{r.score}</div>
          </Link>
        ))
      )}
    </main>
  );
}
