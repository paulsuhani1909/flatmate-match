"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Person = { id: string; name: string; id_verified: boolean };
type Report = { id: number; reporter: string; reported: string; reason: string; created_at: string };
const btn = "border-2 border-black px-3 py-2 text-xs font-extrabold tracking-wider focus-visible:outline-2 focus-visible:outline-signal";

export default function Admin() {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [reports, setReports] = useState<Report[]>([]);
  const [bans, setBans] = useState<string[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [ready, setReady] = useState(false);
  const [people, setPeople] = useState<Person[]>([]);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const [r, b] = await Promise.all([
      sb.from("reports").select("*").eq("resolved", false).order("created_at", { ascending: false }),
      sb.from("bans").select("user_id"),
    ]);
    const rs = (r.data ?? []) as Report[];
    const bs = (b.data ?? []).map((x: { user_id: string }) => x.user_id);
    const ids = [...new Set([...rs.flatMap((x) => [x.reporter, x.reported]), ...bs])];
    const { data: ps } = ids.length ? await sb.from("profiles").select("id, name").in("id", ids) : { data: [] };
    setNames(Object.fromEntries((ps ?? []).map((p: { id: string; name: string }) => [p.id, p.name])));
    const { data: everyone } = await sb.from("profiles").select("id, name, id_verified").order("name");
    setPeople((everyone ?? []) as Person[]);
    setReports(rs);
    setBans(bs);
    setReady(true);
  }, [sb]);

  useEffect(() => {
    (async () => {
      const { data } = await sb.rpc("is_admin");
      if (!data) return router.replace("/discover");
      await load();
    })();
  }, [sb, router, load]);

  async function run(job: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await job;
    setMsg(error ? error.message : "");
    setConfirm(null);
    await load();
  }

  if (!ready) return <main className="p-5 font-bold">Loading...</main>;

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-5 pt-6">
      <div className="flex justify-between border-b-[3px] border-black pb-1.5 text-xs font-bold">
        <span>FLATMATES</span>
        <span>ADMIN</span>
      </div>
      <h1 className="my-4 text-[40px] font-extrabold leading-none tracking-tight">Reports.</h1>
      {reports.length === 0 && <p className="text-sm">No open reports.</p>}
      {reports.map((r) => (
        <div key={r.id} className="border-t border-black py-3">
          <div className="text-lg font-extrabold">{names[r.reported] ?? "Unknown"}</div>
          <div className="text-xs font-bold">REPORTED BY {(names[r.reporter] ?? "UNKNOWN").toUpperCase()}</div>
          <p className="mt-1 text-sm">{r.reason}</p>
          <div className="mt-2 flex gap-2">
            {bans.includes(r.reported) ? (
              <span className="py-2 text-xs font-extrabold text-signal">BANNED</span>
            ) : confirm === r.reported ? (
              <button className={`${btn} bg-signal text-white`} onClick={() => run(sb.from("bans").insert({ user_id: r.reported }))}>CONFIRM BAN</button>
            ) : (
              <button className={btn} onClick={() => setConfirm(r.reported)}>BAN</button>
            )}
            <button className={btn} onClick={() => run(sb.from("reports").update({ resolved: true }).eq("id", r.id))}>RESOLVE</button>
          </div>
        </div>
      ))}
      <h2 className="mt-6 text-2xl font-extrabold">ID checks.</h2>
      <p className="mb-1 text-xs">Verify someone only after you’ve seen their ID in person or on a video call. Don’t collect or store copies.</p>
      {people.map((x) => (
        <div key={x.id} className="flex items-center justify-between border-t border-black py-2">
          <span className="font-bold">{x.name}</span>
          <button className={`${btn} ${x.id_verified ? "bg-black text-white" : ""}`}
            onClick={() => run(sb.rpc("admin_set_verified", { target: x.id, value: !x.id_verified }))}>
            {x.id_verified ? "VERIFIED. UNDO" : "MARK VERIFIED"}
          </button>
        </div>
      ))}
      <h2 className="mt-6 text-2xl font-extrabold">Banned.</h2>
      {bans.length === 0 && <p className="text-sm">Nobody is banned.</p>}
      {bans.map((b) => (
        <div key={b} className="flex items-center justify-between border-t border-black py-2">
          <span className="font-bold">{names[b] ?? "Unknown"}</span>
          <button className={btn} onClick={() => run(sb.from("bans").delete().eq("user_id", b))}>UNBAN</button>
        </div>
      ))}
      {msg && <p className="mt-2 text-sm font-bold text-signal">{msg}</p>}
    </main>
  );
}
