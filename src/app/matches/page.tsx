"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { compat, type Listing, type Prof } from "@/lib/compat";

type Row = { id: string; p: Prof; score: number; last: string; at: string; unread: number };
type M = { match_id: string; sender: string; body: string; created_at: string; read_at: string | null };

export default function Matches() {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [rows, setRows] = useState<Row[]>([]);
  const [ready, setReady] = useState(false);
  const [uid, setUid] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data: u } = await sb.auth.getUser();
    if (!u.user) return router.push("/login");
    const me = u.user.id;
    setUid(me);
    const { data: mine } = await sb.from("profiles").select("*").eq("id", me).maybeSingle();
    if (!mine) return router.push("/profile");
    const { data: ms } = await sb.from("matches").select("*").or(`user_a.eq.${me},user_b.eq.${me}`);
    const list = ms ?? [];
    const ids = list.map((m: { user_a: string; user_b: string }) => (m.user_a === me ? m.user_b : m.user_a));
    const mids = list.map((m: { id: string }) => m.id);
    const [{ data: ps }, { data: msgs }] = await Promise.all([
      ids.length ? sb.from("profiles").select("*").in("id", ids) : Promise.resolve({ data: [] }),
      mids.length
        ? sb.from("messages").select("match_id, sender, body, created_at, read_at").in("match_id", mids)
            .order("created_at", { ascending: false }).limit(400)
        : Promise.resolve({ data: [] }),
    ]);
    const all = (msgs ?? []) as M[];
    const { data: ls } = await sb.from("listings").select("*").in("owner", [me, ...ids]).eq("active", true);
    const withRoom = (x: Prof): Prof => ({
      ...x,
      listing: x.mode === "have_room" ? (((ls ?? []) as Listing[]).find((l) => l.owner === x.id) ?? null) : null,
    });
    const meP = withRoom(mine as Prof);
    const out: Row[] = [];
    for (const m of list) {
      const oid = m.user_a === me ? m.user_b : m.user_a;
      const found = (ps ?? []).find((x: Prof) => x.id === oid) as Prof | undefined;
      if (!found) continue;
      const p = withRoom(found);
      const mine_ = all.filter((x) => x.match_id === m.id);
      const last = mine_[0];
      out.push({
        id: m.id, p, score: compat(meP, p).score,
        last: last ? `${last.sender === me ? "You: " : ""}${last.body}` : "Say hello to start.",
        at: last?.created_at ?? m.created_at,
        unread: mine_.filter((x) => x.sender !== me && !x.read_at).length,
      });
    }
    out.sort((a, b) => b.at.localeCompare(a.at));
    setRows(out);
    setReady(true);
  }, [sb, router]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    if (!uid) return;
    const ch = sb
      .channel("matches-list")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, () => load())
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages" }, () => load())
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "matches" }, () => load())
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [sb, uid, load]);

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
        rows.map((r) => (
          <Link key={r.id} href={`/matches/${r.id}`}
            className="flex items-center gap-3 border-t border-black py-3.5 focus-visible:outline-2 focus-visible:outline-signal">
            <span aria-label={r.unread ? `${r.unread} unread` : "no unread messages"}
              className={`h-3 w-3 flex-none rounded-full ${r.unread ? "bg-signal" : "border border-black"}`} />
            <div className="min-w-0 flex-1">
              <div className={`text-2xl leading-none ${r.unread ? "font-extrabold" : "font-bold"}`}>{r.p.name}, {r.p.age}</div>
              <div className="mt-1 truncate text-sm">{r.last}</div>
            </div>
            <div className="text-[40px] font-extrabold leading-none tracking-tighter">{r.score}</div>
          </Link>
        ))
      )}
    </main>
  );
}
