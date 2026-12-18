"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { compat, type Prof } from "@/lib/compat";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal";

export default function Discover() {
  const router = useRouter();
  const [me, setMe] = useState<Prof | null>(null);
  const [deck, setDeck] = useState<Prof[]>([]);
  const [ready, setReady] = useState(false);
  const [msg, setMsg] = useState("");
  const [matchId, setMatchId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const sb = createClient();
      const { data: u } = await sb.auth.getUser();
      if (!u.user) return router.push("/login");
      const { data: mine } = await sb.from("profiles").select("*").eq("id", u.user.id).maybeSingle();
      if (!mine) return router.push("/profile");
      const [all, seen, hid] = await Promise.all([
        sb.from("profiles").select("*").neq("id", u.user.id),
        sb.from("swipes").select("target").eq("swiper", u.user.id),
        sb.rpc("hidden_ids"),
      ]);
      const skip = new Set<string>([
        ...(seen.data ?? []).map((s: { target: string }) => s.target),
        ...((hid.data ?? []) as string[]),
      ]);
      const list = ((all.data ?? []) as Prof[])
        .filter((p) => !skip.has(p.id))
        .sort((a, b) => compat(mine as Prof, b).score - compat(mine as Prof, a).score);
      setMe(mine as Prof);
      setDeck(list);
      setReady(true);
    })();
  }, [router]);

  async function swipe(liked: boolean) {
    if (!me || !deck[0] || busy) return;
    setBusy(true);
    setMsg("");
    setMatchId(null);
    const sb = createClient();
    const p = deck[0];
    const { error } = await sb.from("swipes").insert({ swiper: me.id, target: p.id, liked });
    if (error) {
      setMsg(error.message);
      setBusy(false);
      return;
    }
    if (liked) {
      const a = me.id < p.id ? me.id : p.id;
      const b = me.id < p.id ? p.id : me.id;
      const { data: m } = await sb.from("matches").select("id").eq("user_a", a).eq("user_b", b).maybeSingle();
      if (m) {
        setMatchId(m.id);
        setMsg(`It’s a match with ${p.name}.`);
      }
    }
    setDeck(deck.slice(1));
    setBusy(false);
  }

  if (!ready) return <main className="p-5 font-bold">Loading...</main>;
  const p = deck[0];
  const c = p && me ? compat(me, p) : null;

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-5 pt-6">
      <div className="flex justify-between border-b-[3px] border-black pb-1.5 text-xs font-bold">
        <span>FLATMATES</span>
        <span>DISCOVER</span>
      </div>
      {msg && (
        <div className="mt-3 border-2 border-signal p-3 text-sm font-bold text-signal">
          {msg}{" "}
          {matchId && (
            <Link href={`/matches/${matchId}`} className="underline">
              OPEN CHAT
            </Link>
          )}
        </div>
      )}
      {p && c ? (
        <div className="mt-4 flex flex-col gap-3">
          <div className="flex gap-3.5">
            <div className="text-[150px] font-extrabold leading-[0.8] tracking-[-6px] text-signal">{c.score}</div>
            <div className="pt-1.5 text-[13px] font-bold">
              PER CENT<br />COMPATIBLE<br />{c.verdict.toUpperCase()}
            </div>
          </div>
          <div className="flex gap-3.5">
            <div className="grid h-[170px] w-[140px] flex-none place-items-center overflow-hidden bg-neutral-200 text-[80px] font-extrabold">
              {p.photo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.photo_url} alt={`${p.name}’s photo`} className="h-full w-full object-cover" />
              ) : (
                p.name[0].toUpperCase()
              )}
            </div>
            <div>
              <h1 className="text-[34px] font-extrabold leading-none">{p.name},<br />{p.age}</h1>
              <p className="mt-2 text-[13px]">
                {p.role}<br />{p.area}<br />{p.id_verified ? "ID verified" : "ID not verified"}
              </p>
            </div>
          </div>
          {p.bio && <p className="text-[15px]">“{p.bio}”</p>}
          <ul>
            {c.lines.map((l) => (
              <li key={l.text} className={`border-b border-black py-1.5 text-sm font-semibold ${l.ok ? "" : "text-signal"}`}>
                {l.text}
              </li>
            ))}
          </ul>
          <div className="flex">
            <button onClick={() => swipe(false)} disabled={busy}
              className={`h-14 flex-1 bg-black text-[15px] font-extrabold uppercase tracking-wider text-white disabled:opacity-50 ${ring}`}>
              Pass
            </button>
            <button onClick={() => swipe(true)} disabled={busy}
              className={`h-14 flex-1 bg-signal text-[15px] font-extrabold uppercase tracking-wider text-white disabled:opacity-50 ${ring}`}>
              Like
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-16">
          <h2 className="text-[32px] font-extrabold tracking-tight">No more profiles.</h2>
          <p className="mt-2 text-[15px]">Check back later, or invite someone to sign up.</p>
        </div>
      )}
    </main>
  );
}
