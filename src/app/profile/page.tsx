"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { LABELS } from "@/lib/compat";

const KEYS = ["sleep", "cleaning", "smoking", "pets"] as const;
type Key = (typeof KEYS)[number];
const TITLE: Record<Key, string> = { sleep: "SLEEP", cleaning: "CLEANING", smoking: "SMOKING", pets: "PETS" };
const field =
  "w-full border-0 border-b-2 border-black bg-transparent py-3 text-[15px] font-semibold placeholder:text-neutral-500 focus:border-signal focus:outline-none";
const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal";

type Form = {
  name: string; age: string; role: string; bio: string; area: string;
  budget_min: string; budget_max: string;
  sleep: number; cleaning: number; smoking: number; pets: number;
  photo_url: string | null;
};
const blank: Form = {
  name: "", age: "", role: "", bio: "", area: "", budget_min: "", budget_max: "",
  sleep: 1, cleaning: 1, smoking: 0, pets: 1, photo_url: null,
};

export default function Profile() {
  const router = useRouter();
  const [uid, setUid] = useState<string | null>(null);
  const [exists, setExists] = useState(false);
  const [verified, setVerified] = useState(false);
  const [f, setF] = useState<Form>(blank);
  const [ready, setReady] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const sb = createClient();
      const { data: u } = await sb.auth.getUser();
      if (!u.user) {
        router.push("/login");
        return;
      }
      setUid(u.user.id);
      const { data: p } = await sb.from("profiles").select("*").eq("id", u.user.id).maybeSingle();
      if (p) {
        setExists(true);
        setVerified(p.id_verified);
        setF({
          name: p.name, age: String(p.age ?? ""), role: p.role ?? "", bio: p.bio ?? "", area: p.area,
          budget_min: String(p.budget_min), budget_max: String(p.budget_max),
          sleep: p.sleep, cleaning: p.cleaning, smoking: p.smoking, pets: p.pets,
          photo_url: p.photo_url,
        });
      }
      setReady(true);
    })();
  }, [router]);

  async function upload(file: File) {
    if (!uid) return;
    if (!file.type.startsWith("image/")) return setMsg("Choose an image file.");
    if (file.size > 3 * 1024 * 1024) return setMsg("The image must be under 3 MB.");
    const sb = createClient();
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
    const path = `${uid}/avatar.${ext}`;
    const { error } = await sb.storage.from("photos").upload(path, file, { upsert: true, contentType: file.type });
    if (error) return setMsg(error.message);
    const url = `${sb.storage.from("photos").getPublicUrl(path).data.publicUrl}?v=${Date.now()}`;
    setF((x) => ({ ...x, photo_url: url }));
    if (exists) await sb.from("profiles").update({ photo_url: url }).eq("id", uid);
    setMsg("Photo uploaded.");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!uid) return;
    const min = Number(f.budget_min), max = Number(f.budget_max);
    if (max < min) return setMsg("Budget up to must be at least budget from.");
    setBusy(true);
    setMsg("");
    const row = {
      name: f.name.trim(), age: Number(f.age), role: f.role.trim() || null, bio: f.bio.trim() || null,
      area: f.area.trim(), budget_min: min, budget_max: max,
      sleep: f.sleep, cleaning: f.cleaning, smoking: f.smoking, pets: f.pets, photo_url: f.photo_url,
    };
    const sb = createClient();
    const { error } = exists
      ? await sb.from("profiles").update(row).eq("id", uid)
      : await sb.from("profiles").insert({ id: uid, ...row });
    setBusy(false);
    if (error) return setMsg(error.message);
    setExists(true);
    router.push("/discover");
  }

  async function verify() {
    const { error } = await createClient().rpc("demo_verify_my_id");
    if (error) return setMsg(error.message);
    setVerified(true);
    setMsg("ID marked as verified. This is a demo check only.");
  }

  if (!ready) return <main className="p-5 font-bold">Loading...</main>;

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-5 pt-6">
      <div className="flex justify-between border-b-[3px] border-black pb-1.5 text-xs font-bold">
        <span>FLATMATES</span>
        <span>02 / HABITS</span>
      </div>
      <h1 className="mt-4 text-[40px] font-extrabold leading-none tracking-tight">Your habits.</h1>

      <form onSubmit={save} className="mt-4 flex flex-col gap-3">
        <div className="flex items-center gap-4">
          <div className="grid h-[84px] w-[70px] flex-none place-items-center overflow-hidden bg-neutral-200 text-3xl font-extrabold">
            {f.photo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={f.photo_url} alt="Your photo" className="h-full w-full object-cover" />
            ) : (
              (f.name[0] ?? "+").toUpperCase()
            )}
          </div>
          <label className={`cursor-pointer border-2 border-black px-3 py-2 text-xs font-extrabold tracking-wider ${ring}`}>
            {f.photo_url ? "CHANGE PHOTO" : "ADD PHOTO"}
            <input type="file" accept="image/*" className="sr-only"
              onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          </label>
        </div>
        <div className="flex gap-4">
          <input className={`${field} flex-[3]`} required aria-label="Name" placeholder="NAME" value={f.name}
            onChange={(e) => setF({ ...f, name: e.target.value })} />
          <input className={`${field} flex-1`} required type="number" min={18} max={99} aria-label="Age"
            placeholder="AGE" value={f.age} onChange={(e) => setF({ ...f, age: e.target.value })} />
        </div>
        <input className={field} aria-label="What you do" placeholder="WHAT YOU DO" value={f.role}
          onChange={(e) => setF({ ...f, role: e.target.value })} />
        <input className={field} required aria-label="Preferred area" placeholder="PREFERRED AREA" value={f.area}
          onChange={(e) => setF({ ...f, area: e.target.value })} />
        <div className="flex gap-4">
          <input className={field} required type="number" min={0} aria-label="Budget from" placeholder="BUDGET FROM"
            value={f.budget_min} onChange={(e) => setF({ ...f, budget_min: e.target.value })} />
          <input className={field} required type="number" min={0} aria-label="Budget up to" placeholder="UP TO"
            value={f.budget_max} onChange={(e) => setF({ ...f, budget_max: e.target.value })} />
        </div>
        {KEYS.map((k) => (
          <div key={k}>
            <div className="text-xs font-extrabold tracking-wider">{TITLE[k]}</div>
            <div className="mt-1 flex">
              {LABELS[k].map((label, i) => (
                <button type="button" key={label} onClick={() => setF({ ...f, [k]: i })}
                  className={`-ml-0.5 min-h-11 flex-1 border-2 border-black px-1 text-xs font-bold uppercase first:ml-0 ${
                    f[k] === i ? "bg-black text-white" : "bg-white"
                  } ${ring}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        ))}
        <textarea className={`${field} resize-none`} rows={2} maxLength={300} aria-label="Short bio"
          placeholder="SHORT BIO" value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} />
        <button disabled={busy}
          className={`h-14 bg-black text-[15px] font-extrabold uppercase tracking-wider text-white disabled:opacity-50 ${ring}`}>
          {busy ? "Saving" : "Save profile"}
        </button>
      </form>

      {exists && (
        <div className="mt-4 flex items-center justify-between border-t border-black py-3 text-sm font-bold">
          <span>ID: {verified ? "VERIFIED (DEMO)" : "NOT VERIFIED"}</span>
          {!verified && (
            <button onClick={verify} className={`border-2 border-black px-3 py-2 text-xs font-extrabold tracking-wider ${ring}`}>
              VERIFY MY ID
            </button>
          )}
        </div>
      )}
      {msg && <p className="mt-2 text-sm font-bold text-signal">{msg}</p>}
    </main>
  );
}
