"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

const ITEMS = [
  ["rent", "Rent split", "Who pays how much, and on which date?"],
  ["deposit", "Deposit", "How much each, and how is it returned?"],
  ["chores", "Chores", "Who does what, and how often?"],
  ["guests", "Guests", "Overnight stays, parties, notice needed?"],
  ["rules", "House rules", "Quiet hours, kitchen, smoking, pets?"],
] as const;
const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal";
const btn = `border-2 border-black px-3 py-2 text-xs font-extrabold tracking-wider disabled:opacity-40 ${ring}`;

type Note = { item: string; note: string };
type Agree = { item: string; user_id: string };

export default function House() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [uid, setUid] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [notes, setNotes] = useState<Note[]>([]);
  const [agrees, setAgrees] = useState<Agree[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const [n, a] = await Promise.all([
      sb.from("house_notes").select("item, note").eq("match_id", id),
      sb.from("house_agreements").select("item, user_id").eq("match_id", id),
    ]);
    setNotes((n.data ?? []) as Note[]);
    setAgrees((a.data ?? []) as Agree[]);
  }, [sb, id]);

  useEffect(() => {
    (async () => {
      const { data: u } = await sb.auth.getUser();
      if (!u.user) return router.push("/login");
      const { data: m } = await sb.from("matches").select("*").eq("id", id).maybeSingle();
      if (!m) return router.push("/matches");
      const other = m.user_a === u.user.id ? m.user_b : m.user_a;
      const { data: p } = await sb.from("profiles").select("name").eq("id", other).maybeSingle();
      setName(p?.name ?? "Them");
      await load();
      setUid(u.user.id);
    })();
  }, [sb, id, router, load]);

  useEffect(() => {
    const ch = sb
      .channel(`house-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "house_notes" }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "house_agreements" }, () => load())
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [sb, id, load]);

  async function save(item: string) {
    const { error } = await sb.from("house_notes").upsert(
      { match_id: id, item, note: (drafts[item] ?? "").trim(), updated_at: new Date().toISOString() },
      { onConflict: "match_id,item" }
    );
    if (error) return setMsg(error.message);
    await load();
    setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([k]) => k !== item)));
  }

  async function toggle(item: string, agreed: boolean) {
    if (!uid) return;
    const { error } = agreed
      ? await sb.from("house_agreements").delete().eq("match_id", id).eq("item", item).eq("user_id", uid)
      : await sb.from("house_agreements").insert({ match_id: id, item, user_id: uid });
    if (error) return setMsg(error.message);
    await load();
  }

  if (!uid) return <main className="p-5 font-bold">Loading...</main>;
  const both = ITEMS.filter(([k]) => agrees.filter((a) => a.item === k).length === 2).length;

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-5 pt-6">
      <div className="flex justify-between border-b-[3px] border-black pb-1.5 text-xs font-bold">
        <Link href={`/matches/${id}`} className={ring}>← CHAT</Link>
        <span>SHARED HOUSE</span>
      </div>
      <h1 className="mt-4 text-[40px] font-extrabold leading-none tracking-tight">House deal.</h1>
      <p className="mt-2 text-sm font-bold text-signal">{both} OF {ITEMS.length} AGREED BY BOTH</p>
      <p className="mb-3 text-xs">A record of what you discussed, not a legal contract. Editing a note clears both agreements.</p>
      {ITEMS.map(([k, title, hint]) => {
        const saved = notes.find((n) => n.item === k)?.note ?? "";
        const value = drafts[k] ?? saved;
        const dirty = value.trim() !== saved;
        const mine = agrees.some((a) => a.item === k && a.user_id === uid);
        const theirs = agrees.some((a) => a.item === k && a.user_id !== uid);
        return (
          <section key={k} className="border-t border-black py-3">
            <h2 className="text-lg font-extrabold">{title}</h2>
            <textarea value={value} rows={2} maxLength={500} placeholder={hint} aria-label={title}
              onChange={(e) => setDrafts({ ...drafts, [k]: e.target.value })}
              className="mt-1 w-full resize-none border-2 border-black p-2 text-sm font-semibold focus:outline-signal" />
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="text-xs font-bold">YOU: {mine ? "AGREED" : "NOT YET"}. {name.toUpperCase()}: {theirs ? "AGREED" : "NOT YET"}.</span>
              {dirty ? (
                <button className={`${btn} bg-black text-white`} onClick={() => save(k)}>SAVE</button>
              ) : (
                <button className={`${btn} ${mine ? "bg-black text-white" : ""}`} disabled={!saved} onClick={() => toggle(k, mine)}>
                  {mine ? "UNDO" : "I AGREE"}
                </button>
              )}
            </div>
          </section>
        );
      })}
      {msg && <p className="mt-2 text-sm font-bold text-signal">{msg}</p>}
    </main>
  );
}
