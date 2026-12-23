"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { compat, rangeOf, type Listing, type Mode, type Prof } from "@/lib/compat";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal";
const inp = "w-full border-0 border-b-2 border-black bg-transparent py-2 text-sm font-semibold placeholder:text-neutral-500 focus:border-signal focus:outline-none";

type Filters = { min: string; max: string; area: string; noSmoke: boolean; noPets: boolean; verified: boolean; minScore: number };
const F0: Filters = { min: "", max: "", area: "", noSmoke: false, noPets: false, verified: false, minScore: 0 };
const urlsOf = (p: Prof) => (p.photos?.length ? p.photos : p.photo_url ? [p.photo_url] : []);

// Room seekers see room owners and the other way round; flat-together people are open to all
const sees = (mine: Mode, theirs: Mode) => mine !== theirs || mine === "flatshare";

function Gallery({ urls, name, size = "h-[170px] w-[140px]" }: { urls: string[]; name: string; size?: string }) {
  const [i, setI] = useState(0);
  const n = urls.length;
  return (
    <div className={`${size} relative grid flex-none select-none place-items-center overflow-hidden bg-neutral-200 text-[80px] font-extrabold`}>
      {n ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={urls[i]} alt={`${name}’s photo ${i + 1}`} draggable={false} className="h-full w-full object-cover" />
      ) : (
        name[0].toUpperCase()
      )}
      {n > 1 && (
        <>
          <button aria-label="Previous photo" onClick={() => setI((i + n - 1) % n)} className="absolute left-0 top-0 h-full w-1/2" />
          <button aria-label="Next photo" onClick={() => setI((i + 1) % n)} className="absolute right-0 top-0 h-full w-1/2" />
          <span className="absolute bottom-1 left-1 bg-black px-1.5 text-[10px] font-bold text-white">{i + 1}/{n}</span>
        </>
      )}
    </div>
  );
}

export default function Discover() {
  const router = useRouter();
  const [me, setMe] = useState<Prof | null>(null);
  const [deck, setDeck] = useState<Prof[]>([]);
  const [ready, setReady] = useState(false);
  const [msg, setMsg] = useState("");
  const [matchId, setMatchId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fl, setFl] = useState<Filters>(F0);
  const [open, setOpen] = useState(false);
  const [dx, setDx] = useState(0);
  const [down, setDown] = useState<number | null>(null);
  const [captured, setCaptured] = useState(false);

  useEffect(() => {
    (async () => {
      const sb = createClient();
      const { data: u } = await sb.auth.getUser();
      if (!u.user) return router.push("/login");
      const { data: mine } = await sb.from("profiles").select("*").eq("id", u.user.id).maybeSingle();
      if (!mine) return router.push("/profile");
      const [all, seen, hid, ls] = await Promise.all([
        sb.from("profiles").select("*").neq("id", u.user.id),
        sb.from("swipes").select("target").eq("swiper", u.user.id),
        sb.rpc("hidden_ids"),
        sb.from("listings").select("*").eq("active", true),
      ]);
      const skip = new Set<string>([
        ...(seen.data ?? []).map((s: { target: string }) => s.target),
        ...((hid.data ?? []) as string[]),
      ]);
      const rooms = new Map(((ls.data ?? []) as Listing[]).map((l) => [l.owner, l]));
      const withRoom = (x: Prof): Prof => ({ ...x, listing: x.mode === "have_room" ? (rooms.get(x.id) ?? null) : null });
      const meP = withRoom(mine as Prof);
      const list = ((all.data ?? []) as Prof[])
        .map(withRoom)
        .filter((p) => !skip.has(p.id) && sees(meP.mode, p.mode))
        .sort((a, b) => compat(meP, b).score - compat(meP, a).score);
      setMe(meP);
      setDeck(list);
      setReady(true);
    })();
  }, [router]);

  const shown = useMemo(() => {
    if (!me) return [];
    const min = fl.min ? Number(fl.min) : null;
    const max = fl.max ? Number(fl.max) : null;
    return deck.filter((p) => {
      const [lo, hi] = rangeOf(p);
      if (min !== null && hi < min) return false;
      if (max !== null && lo > max) return false;
      if (fl.area && !p.area.toLowerCase().includes(fl.area.trim().toLowerCase())) return false;
      if (fl.noSmoke && p.smoking === 2) return false;
      if (fl.noPets && p.pets === 2) return false;
      if (fl.verified && !p.id_verified) return false;
      if (fl.minScore && compat(me, p).score < fl.minScore) return false;
      return true;
    });
  }, [deck, fl, me]);

  async function swipe(liked: boolean): Promise<void> {
    const p = shown[0];
    if (!me || !p || busy) return;
    setBusy(true);
    setMsg("");
    setMatchId(null);
    const sb = createClient();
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
    setDeck((d) => d.filter((x) => x.id !== p.id));
    setBusy(false);
  }

  async function fling(like: boolean) {
    if (busy || !shown[0]) return;
    setDown(null);
    setDx(like ? 520 : -520);
    await new Promise((r) => setTimeout(r, 200));
    await swipe(like);
    setDx(0);
  }

  useEffect(() => {
    function key(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA") return;
      if (e.key === "ArrowRight") fling(true);
      if (e.key === "ArrowLeft") fling(false);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  function onDown(e: React.PointerEvent) {
    if (busy) return;
    setDown(e.clientX);
    setCaptured(false);
  }
  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    if (down === null) return;
    const d = e.clientX - down;
    if (!captured && Math.abs(d) > 6) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setCaptured(true);
    }
    if (captured || Math.abs(d) > 6) setDx(d);
  }
  function onUp() {
    if (down === null) return;
    const d = dx;
    setDown(null);
    setCaptured(false);
    if (d > 110) fling(true);
    else if (d < -110) fling(false);
    else setDx(0);
  }

  if (!ready) return <main className="p-5 font-bold">Loading...</main>;
  const p = shown[0];
  const c = p && me ? compat(me, p) : null;
  const upd = (patch: Partial<Filters>) => setFl((x) => ({ ...x, ...patch }));
  const active = JSON.stringify(fl) !== JSON.stringify(F0);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-5 pt-6">
      <div className="flex justify-between border-b-[3px] border-black pb-1.5 text-xs font-bold">
        <span>FLATMATES</span>
        <button onClick={() => setOpen(!open)} className={`underline ${active ? "text-signal" : ""} ${ring}`}>
          FILTERS{active ? " ON" : ""}
        </button>
      </div>

      {open && (
        <div className="mt-3 flex flex-col gap-2 border-2 border-black p-3">
          <div className="flex gap-4">
            <input className={inp} type="number" min={0} aria-label="Budget at least" placeholder="BUDGET FROM" value={fl.min} onChange={(e) => upd({ min: e.target.value })} />
            <input className={inp} type="number" min={0} aria-label="Budget at most" placeholder="UP TO" value={fl.max} onChange={(e) => upd({ max: e.target.value })} />
          </div>
          <input className={inp} aria-label="Area contains" placeholder="AREA CONTAINS" value={fl.area} onChange={(e) => upd({ area: e.target.value })} />
          {([["noSmoke", "No smokers"], ["noPets", "No pets"], ["verified", "ID verified only"]] as const).map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 text-sm font-bold">
              <input type="checkbox" checked={fl[k]} onChange={(e) => upd({ [k]: e.target.checked })} className="h-4 w-4 accent-black" />
              {label}
            </label>
          ))}
          <label className="flex items-center gap-2 text-sm font-bold">
            Minimum score
            <select value={fl.minScore} onChange={(e) => upd({ minScore: Number(e.target.value) })}
              className="border-2 border-black bg-white px-2 py-1 text-sm">
              <option value={0}>Any</option>
              <option value={55}>55+</option>
              <option value={75}>75+</option>
            </select>
          </label>
          <button onClick={() => setFl(F0)} className={`self-start text-xs font-extrabold tracking-wider underline ${ring}`}>CLEAR FILTERS</button>
        </div>
      )}

      {msg && (
        <div className="mt-3 border-2 border-signal p-3 text-sm font-bold text-signal">
          {msg}{" "}
          {matchId && <Link href={`/matches/${matchId}`} className="underline">OPEN CHAT</Link>}
        </div>
      )}

      {p && c ? (
        <div className="mt-4 flex flex-col gap-3">
          <div
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
            style={{ transform: `translateX(${dx}px) rotate(${dx / 25}deg)`, transition: down === null ? "transform .2s" : "none", touchAction: "pan-y" }}
            className="relative flex select-none flex-col gap-3"
          >
            <span style={{ opacity: Math.min(1, Math.max(0, dx) / 100) }}
              className="pointer-events-none absolute right-0 top-0 z-10 -rotate-6 border-4 border-signal px-2 text-2xl font-extrabold text-signal">LIKE</span>
            <span style={{ opacity: Math.min(1, Math.max(0, -dx) / 100) }}
              className="pointer-events-none absolute left-0 top-0 z-10 rotate-6 border-4 border-black px-2 text-2xl font-extrabold">NOPE</span>
            <div className="flex gap-3.5">
              <div className="text-[150px] font-extrabold leading-[0.8] tracking-[-6px] text-signal">{c.score}</div>
              <div className="pt-1.5 text-[13px] font-bold">PER CENT<br />COMPATIBLE<br />{c.verdict.toUpperCase()}</div>
            </div>
            <div className="flex gap-3.5">
              <Gallery key={p.id} urls={urlsOf(p)} name={p.name} />
              <div>
                <h1 className="text-[34px] font-extrabold leading-none">{p.name},<br />{p.age}</h1>
                <p className="mt-2 text-[13px]">{p.role}<br />{p.area}<br />{p.id_verified ? "ID verified" : "ID not verified"}</p>
              </div>
            </div>
            {p.listing && (
              <div className="border-2 border-black p-3">
                <div className="text-xs font-extrabold tracking-wider text-signal">THE ROOM</div>
                <div className="text-xl font-extrabold leading-tight">{p.listing.title}</div>
                <p className="text-sm font-bold">
                  {p.listing.rent}/month{p.listing.deposit ? `, deposit ${p.listing.deposit}` : ""}
                  {p.listing.available_from ? `, from ${p.listing.available_from}` : ""}
                </p>
                <p className="text-sm">{[p.listing.furnished && "Furnished", p.listing.bills_included && "Bills included"].filter(Boolean).join(", ")}</p>
                {p.listing.description && <p className="mt-1 text-sm">{p.listing.description}</p>}
                {p.listing.photos.length > 0 && (
                  <div className="mt-2">
                    <Gallery key={`room-${p.id}`} urls={p.listing.photos} name="Room" size="h-[150px] w-full" />
                  </div>
                )}
              </div>
            )}
            {p.bio && <p className="text-[15px]">“{p.bio}”</p>}
            <ul>
              {c.lines.map((l) => (
                <li key={l.text} className={`border-b border-black py-1.5 text-sm font-semibold ${l.ok ? "" : "text-signal"}`}>{l.text}</li>
              ))}
            </ul>
          </div>
          <div className="flex">
            <button onClick={() => fling(false)} disabled={busy}
              className={`h-14 flex-1 bg-black text-[15px] font-extrabold uppercase tracking-wider text-white disabled:opacity-50 ${ring}`}>Pass</button>
            <button onClick={() => fling(true)} disabled={busy}
              className={`h-14 flex-1 bg-signal text-[15px] font-extrabold uppercase tracking-wider text-white disabled:opacity-50 ${ring}`}>Like</button>
          </div>
          <p className="text-center text-xs font-bold">DRAG THE CARD, OR USE ← → KEYS</p>
        </div>
      ) : (
        <div className="mt-16">
          <h2 className="text-[32px] font-extrabold tracking-tight">No more profiles.</h2>
          <p className="mt-2 text-[15px]">
            {deck.length > 0 ? "Your filters hide everyone left. Try clearing them." : "Check back later, or invite someone to sign up."}
          </p>
        </div>
      )}
    </main>
  );
}
