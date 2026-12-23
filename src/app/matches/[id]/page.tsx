"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { compat, type Listing, type Prof } from "@/lib/compat";

type Msg = { id: number; sender: string; body: string; created_at: string; read_at: string | null };
type Step = { user_id: string; met: boolean };
type Panel = "" | "unmatch" | "block" | "report";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal";
const small = `border-2 border-black px-3 py-2 text-xs font-extrabold tracking-wider disabled:opacity-40 ${ring}`;
const QUICK = ["How do you split bills?", "Are weekend guests okay?", "How do you handle chores?"];

export default function Chat() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [me, setMe] = useState<Prof | null>(null);
  const [p, setP] = useState<Prof | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [steps, setSteps] = useState<Step[]>([]);
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [panel, setPanel] = useState<Panel>("");
  const [reason, setReason] = useState("");
  const [ready, setReady] = useState(false);
  const meId = me?.id;
  const bottom = useRef<HTMLDivElement>(null);
  const chRef = useRef<ReturnType<typeof sb.channel> | null>(null);
  const lastTyping = useRef(0);
  const typingTimer = useRef<number | undefined>(undefined);
  const [typing, setTyping] = useState(false);

  const loadSteps = useCallback(async () => {
    const { data } = await sb.from("match_steps").select("user_id, met").eq("match_id", id);
    setSteps((data ?? []) as Step[]);
  }, [sb, id]);

  const loadProfiles = useCallback(async (a: string, b: string) => {
    const [{ data }, { data: ls }] = await Promise.all([
      sb.from("profiles").select("*").in("id", [a, b]),
      sb.from("listings").select("*").in("owner", [a, b]).eq("active", true),
    ]);
    return ((data ?? []) as Prof[]).map((r) => ({
      ...r,
      listing: r.mode === "have_room" ? (((ls ?? []) as Listing[]).find((l) => l.owner === r.id) ?? null) : null,
    }));
  }, [sb]);

  useEffect(() => {
    (async () => {
      const { data: u } = await sb.auth.getUser();
      if (!u.user) return router.push("/login");
      const { data: m } = await sb.from("matches").select("*").eq("id", id).maybeSingle();
      if (!m) return router.push("/matches");
      const other = m.user_a === u.user.id ? m.user_b : m.user_a;
      const rows = await loadProfiles(u.user.id, other);
      const mine = rows.find((r) => r.id === u.user.id);
      const theirs = rows.find((r) => r.id === other);
      if (!mine || !theirs) return router.push("/matches");
      const { data: ms } = await sb.from("messages").select("*").eq("match_id", id).order("created_at");
      setMe(mine);
      setP(theirs);
      setMsgs((ms ?? []) as Msg[]);
      await loadSteps();
      setReady(true);
    })();
  }, [sb, id, router, loadProfiles, loadSteps]);

  useEffect(() => {
    if (!ready) return;
    const ch = sb
      .channel(`chat-${id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `match_id=eq.${id}` },
        (e) => setMsgs((cur) => (cur.some((x) => x.id === (e.new as Msg).id) ? cur : [...cur, e.new as Msg])))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages", filter: `match_id=eq.${id}` },
        (e) => setMsgs((cur) => cur.map((x) => (x.id === (e.new as Msg).id ? { ...x, ...(e.new as Msg) } : x))))
      .on("postgres_changes", { event: "*", schema: "public", table: "match_steps", filter: `match_id=eq.${id}` },
        () => loadSteps())
      .on("broadcast", { event: "typing" }, (e) => {
        if ((e.payload as { uid?: string }).uid === meId) return;
        setTyping(true);
        window.clearTimeout(typingTimer.current);
        typingTimer.current = window.setTimeout(() => setTyping(false), 3000);
      })
      .subscribe();
    chRef.current = ch;
    return () => {
      chRef.current = null;
      sb.removeChannel(ch);
    };
  }, [sb, id, ready, meId, loadSteps]);

  useEffect(() => {
    if (!ready || !meId) return;
    if (msgs.some((m) => m.sender !== meId && !m.read_at)) {
      sb.from("messages").update({ read_at: new Date().toISOString() })
        .eq("match_id", id).neq("sender", meId).is("read_at", null).then(() => {});
    }
  }, [sb, id, ready, meId, msgs]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [msgs]);

  async function send(body: string) {
    const t = body.trim();
    if (!t || !me) return;
    setNote("");
    const { data, error } = await sb.from("messages").insert({ match_id: id, sender: me.id, body: t }).select().single();
    if (error) return setNote("Couldn’t send. This match may have ended.");
    setMsgs((cur) => (cur.some((x) => x.id === data.id) ? cur : [...cur, data as Msg]));
    setText("");
  }

  async function verifyMe() {
    const { error } = await sb.rpc("demo_verify_my_id");
    if (error) return setNote(error.message);
    if (me && p) {
      const rows = await loadProfiles(me.id, p.id);
      setMe(rows.find((r) => r.id === me.id) ?? me);
      setP(rows.find((r) => r.id === p.id) ?? p);
    }
  }

  async function refreshThem() {
    if (!me || !p) return;
    const rows = await loadProfiles(me.id, p.id);
    setP(rows.find((r) => r.id === p.id) ?? p);
    setNote(p.id_verified ? "" : "Still not verified. Ask them to verify in their profile.");
  }

  async function markMet() {
    if (!me) return;
    const { error } = await sb.from("match_steps").upsert({ match_id: id, user_id: me.id, met: true }, { onConflict: "match_id,user_id" });
    if (error) return setNote(error.message);
    await loadSteps();
  }

  async function unmatch() {
    const { error } = await sb.from("matches").delete().eq("id", id);
    if (error) return setNote(error.message);
    router.push("/matches");
  }

  async function block() {
    if (!me || !p) return;
    const { error } = await sb.from("blocks").insert({ blocker: me.id, blocked: p.id });
    if (error) return setNote(error.message);
    router.push("/matches");
  }

  async function report() {
    if (!me || !p) return;
    if (reason.trim().length < 3) return setNote("Tell us what happened (at least 3 characters).");
    const { error } = await sb.from("reports").insert({ reporter: me.id, reported: p.id, reason: reason.trim() });
    if (error) return setNote(error.message);
    setReason("");
    setPanel("");
    setNote("Report sent. You can also block this person.");
  }

  if (!ready || !me || !p) return <main className="p-5 font-bold">Loading...</main>;

  const c = compat(me, p);
  const mine = msgs.filter((m) => m.sender === me.id).length;
  const lastMineId = [...msgs].reverse().find((m) => m.sender === me.id)?.id;
  const s1 = mine >= 3;
  const s2 = me.id_verified && p.id_verified;
  const metMe = steps.find((s) => s.user_id === me.id)?.met ?? false;
  const metThem = steps.find((s) => s.user_id === p.id)?.met ?? false;
  const s3 = s2 && metMe && metThem;

  const Step = ({ n, title, done, locked, children }: { n: string; title: string; done: boolean; locked: boolean; children: React.ReactNode }) => (
    <li className={`flex gap-3 border-t border-black py-2.5 ${locked ? "opacity-40" : ""}`}>
      <span className={`grid h-7 w-7 flex-none place-items-center border-2 border-black text-[13px] font-extrabold ${done ? "bg-black text-white" : ""}`}>{n}</span>
      <div className="flex-1 text-sm">
        <div className="font-extrabold">{title}</div>
        {children}
      </div>
    </li>
  );

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-5 pt-6">
      <div className="flex justify-between border-b-[3px] border-black pb-1.5 text-xs font-bold">
        <Link href="/matches" className={ring}>← MATCHES</Link>
        <span>04 / CHAT</span>
      </div>

      <div className="mt-3 flex items-baseline justify-between">
        <h1 className="text-[40px] font-extrabold leading-none tracking-tight">{p.name}, {p.age}</h1>
        <span className="text-xs font-extrabold tracking-wider text-signal">{c.score} {c.verdict.toUpperCase()}</span>
      </div>

      {[me, p].map((x) => x.listing && (
        <p key={x.id} className="mt-1 text-xs font-bold tracking-wider">
          {x.id === me.id ? "YOUR ROOM" : "THEIR ROOM"}: {x.listing.title.toUpperCase()}, {x.listing.rent}/MONTH
        </p>
      ))}

      <Link href={`/matches/${id}/house`} className={`mt-2 block bg-black py-3 text-center text-xs font-extrabold tracking-wider text-white ${ring}`}>
        SHARED HOUSE CHECKLIST
      </Link>

      <div className="mt-2 flex gap-2">
        <button className={small} onClick={() => setPanel(panel === "unmatch" ? "" : "unmatch")}>UNMATCH</button>
        <button className={small} onClick={() => setPanel(panel === "block" ? "" : "block")}>BLOCK</button>
        <button className={small} onClick={() => setPanel(panel === "report" ? "" : "report")}>REPORT</button>
      </div>

      {panel === "unmatch" && (
        <div className="mt-2 border-2 border-signal p-3 text-sm font-bold text-signal">
          Unmatch {p.name}? The chat is deleted.
          <div className="mt-2 flex gap-2">
            <button className={`${small} bg-signal text-white`} onClick={unmatch}>UNMATCH</button>
            <button className={`${small} text-black`} onClick={() => setPanel("")}>KEEP</button>
          </div>
        </div>
      )}
      {panel === "block" && (
        <div className="mt-2 border-2 border-signal p-3 text-sm font-bold text-signal">
          Block {p.name}? You won’t see each other again and the match ends.
          <div className="mt-2 flex gap-2">
            <button className={`${small} bg-signal text-white`} onClick={block}>BLOCK</button>
            <button className={`${small} text-black`} onClick={() => setPanel("")}>CANCEL</button>
          </div>
        </div>
      )}
      {panel === "report" && (
        <div className="mt-2 border-2 border-signal p-3 text-sm font-bold text-signal">
          What happened?
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={3}
            aria-label="Report reason"
            className="mt-2 w-full border-2 border-black p-2 text-sm font-semibold text-black focus:outline-signal" />
          <div className="mt-2 flex gap-2">
            <button className={`${small} bg-signal text-white`} onClick={report}>SEND REPORT</button>
            <button className={`${small} text-black`} onClick={() => setPanel("")}>CANCEL</button>
          </div>
        </div>
      )}

      <div className="mt-3 max-h-72 overflow-y-auto">
        {msgs.length === 0 && <p className="border-t border-black py-2 text-sm">Say hello to start.</p>}
        {msgs.map((m) => (
          <div key={m.id} className="border-t border-black py-1.5">
            <div className={`text-[11px] font-extrabold tracking-wider ${m.sender === me.id ? "text-signal" : ""}`}>
              {m.sender === me.id ? "YOU" : p.name.toUpperCase()}
              {m.sender === me.id && m.id === lastMineId && m.read_at ? <span className="ml-2 text-black">SEEN</span> : null}
            </div>
            <p className="text-[15px]">{m.body}</p>
          </div>
        ))}
          {typing && <p className="border-t border-black py-1.5 text-[11px] font-extrabold tracking-wider">{p.name.toUpperCase()} IS TYPING...</p>}
        <div ref={bottom} />
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {QUICK.map((q) => (
          <button key={q} onClick={() => send(q)} className={`${small} font-bold`}>{q}</button>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="mt-2 flex gap-2">
        <input value={text} maxLength={1000} aria-label="Message"
          onChange={(e) => {
            setText(e.target.value);
            const now = Date.now();
            if (now - lastTyping.current > 1500) {
              lastTyping.current = now;
              chRef.current?.send({ type: "broadcast", event: "typing", payload: { uid: me.id } });
            }
          }}
          placeholder="WRITE A MESSAGE"
          className="flex-1 border-0 border-b-2 border-black bg-transparent py-2 text-[15px] font-semibold placeholder:text-neutral-500 focus:border-signal focus:outline-none" />
        <button className={`${small} bg-black text-white`}>SEND</button>
      </form>
      {note && <p className="mt-2 text-sm font-bold text-signal">{note}</p>}

      <h2 className="mt-5 text-[22px] font-extrabold leading-tight">Before you sign anything.</h2>
      <p className="mb-2 text-xs font-bold text-signal">NO DEPOSIT, NO SIGNING UNTIL STEPS 1 TO 3.</p>
      <ol>
        <Step n="1" title="Chat first" done={s1} locked={false}>
          <p>{Math.min(mine, 3)} of 3 messages sent. Cover rent split, chores and guests.</p>
        </Step>
        <Step n="2" title="Verify IDs" done={s2} locked={!s1}>
          <p>You: {me.id_verified ? "verified" : "not verified"}. {p.name}: {p.id_verified ? "verified" : "not verified"}.</p>
          {s1 && (
            <div className="mt-1.5 flex gap-2">
              {!me.id_verified && <button className={small} onClick={verifyMe}>VERIFY MY ID</button>}
              {!p.id_verified && <button className={small} onClick={refreshThem}>CHECK THEM AGAIN</button>}
            </div>
          )}
          <p className="mt-1 text-xs">Demo check only. A real ID provider replaces it before launch.</p>
        </Step>
        <Step n="3" title="Meet first" done={s3} locked={!s2}>
          <p>Meet in a public place and see the flat. You: {metMe ? "met" : "not yet"}. {p.name}: {metThem ? "met" : "not yet"}.</p>
          {s2 && !s3 && (
            <div className="mt-1.5 flex gap-2">
              <button className={small} onClick={() => send("Can we meet somewhere public first, then see the flat?")}>SUGGEST A MEET-UP</button>
              <button className={small} disabled={metMe} onClick={markMet}>{metMe ? "MARKED AS MET" : "WE MET"}</button>
            </div>
          )}
        </Step>
        <Step n="4" title="Sign" done={false} locked={!s3}>
          <p>{s3 ? "Unlocked. Read the full agreement and check the deposit terms before you sign." : "Locked until steps 1 to 3 are done."}</p>
        </Step>
      </ol>
    </main>
  );
}
