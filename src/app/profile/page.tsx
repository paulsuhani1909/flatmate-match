"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { LABELS, type Mode } from "@/lib/compat";

const KEYS = ["sleep", "cleaning", "smoking", "pets"] as const;
type Key = (typeof KEYS)[number];
const TITLE: Record<Key, string> = { sleep: "SLEEP", cleaning: "CLEANING", smoking: "SMOKING", pets: "PETS" };
const field =
  "w-full border-0 border-b-2 border-black bg-transparent py-3 text-[15px] font-semibold placeholder:text-neutral-500 focus:border-signal focus:outline-none";
const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal";
const MAX_PHOTOS = 4;
const MODES: [Mode, string][] = [["need_room", "Need a room"], ["have_room", "Have a room"], ["flatshare", "Find a flat together"]];

type Form = {
  name: string; age: string; role: string; bio: string; area: string;
  budget_min: string; budget_max: string;
  sleep: number; cleaning: number; smoking: number; pets: number;
  photos: string[];
  mode: Mode;
};
const blank: Form = {
  name: "", age: "", role: "", bio: "", area: "", budget_min: "", budget_max: "",
  sleep: 1, cleaning: 1, smoking: 0, pets: 1, photos: [], mode: "flatshare",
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
  const [confirmDel, setConfirmDel] = useState(false);
  const [del, setDel] = useState("");

  useEffect(() => {
    (async () => {
      const sb = createClient();
      const { data: u } = await sb.auth.getUser();
      if (!u.user) return router.push("/login");
      setUid(u.user.id);
      const { data: p } = await sb.from("profiles").select("*").eq("id", u.user.id).maybeSingle();
      if (p) {
        setExists(true);
        setVerified(p.id_verified);
        setF({
          name: p.name, age: String(p.age ?? ""), role: p.role ?? "", bio: p.bio ?? "", area: p.area,
          budget_min: String(p.budget_min), budget_max: String(p.budget_max),
          sleep: p.sleep, cleaning: p.cleaning, smoking: p.smoking, pets: p.pets,
          mode: p.mode ?? "flatshare",
          photos: p.photos?.length ? p.photos : p.photo_url ? [p.photo_url] : [],
        });
      }
      setReady(true);
    })();
  }, [router]);

  async function upload(file: File) {
    if (!uid) return;
    if (f.photos.length >= MAX_PHOTOS) return setMsg("You can add up to 4 photos.");
    if (!file.type.startsWith("image/")) return setMsg("Choose an image file.");
    if (file.size > 3 * 1024 * 1024) return setMsg("The image must be under 3 MB.");
    const sb = createClient();
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
    const path = `${uid}/photo-${Date.now()}.${ext}`;
    const { error } = await sb.storage.from("photos").upload(path, file, { contentType: file.type });
    if (error) return setMsg(error.message);
    const url = sb.storage.from("photos").getPublicUrl(path).data.publicUrl;
    setF((x) => ({ ...x, photos: [...x.photos, url] }));
    setMsg("Photo added. Press Save profile to keep it.");
  }

  function removePhoto(i: number) {
    setF((x) => ({ ...x, photos: x.photos.filter((_, j) => j !== i) }));
  }
  function makeMain(i: number) {
    setF((x) => ({ ...x, photos: [x.photos[i], ...x.photos.filter((_, j) => j !== i)] }));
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
      sleep: f.sleep, cleaning: f.cleaning, smoking: f.smoking, pets: f.pets,
      photos: f.photos, photo_url: f.photos[0] ?? null, mode: f.mode,
    };
    const sb = createClient();
    const { error } = exists
      ? await sb.from("profiles").update(row).eq("id", uid)
      : await sb.from("profiles").insert({ id: uid, ...row });
    setBusy(false);
    if (error) return setMsg(error.message);
    setExists(true);
    router.push(f.mode === "have_room" ? "/listing" : "/discover");
  }

  async function verify() {
    const { error } = await createClient().rpc("demo_verify_my_id");
    if (error) return setMsg(error.message);
    setVerified(true);
    setMsg("ID marked as verified. This is a demo check only.");
  }

  async function deleteAccount() {
    if (del !== "DELETE" || !uid) return;
    const sb = createClient();
    const { data: files } = await sb.storage.from("photos").list(uid);
    if (files?.length) await sb.storage.from("photos").remove(files.map((x) => `${uid}/${x.name}`));
    const { error } = await sb.rpc("delete_my_account");
    if (error) return setMsg(error.message);
    try { await sb.auth.signOut(); } catch {}
    router.push("/login");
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
        <div>
          <div className="text-xs font-extrabold tracking-wider">PHOTOS ({f.photos.length}/{MAX_PHOTOS}). FIRST ONE IS YOUR MAIN PHOTO.</div>
          <div className="mt-1.5 grid grid-cols-4 gap-2">
            {Array.from({ length: MAX_PHOTOS }).map((_, i) => {
              const url = f.photos[i];
              return url ? (
                <div key={url} className="relative aspect-[3/4] overflow-hidden bg-neutral-200">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
                  <button type="button" onClick={() => removePhoto(i)} aria-label={`Remove photo ${i + 1}`}
                    className={`absolute right-0 top-0 bg-black px-1.5 text-sm font-extrabold text-white ${ring}`}>×</button>
                  {i > 0 && (
                    <button type="button" onClick={() => makeMain(i)}
                      className={`absolute bottom-0 left-0 right-0 bg-black py-0.5 text-[10px] font-bold text-white ${ring}`}>MAKE MAIN</button>
                  )}
                </div>
              ) : (
                <label key={i} className={`grid aspect-[3/4] cursor-pointer place-items-center border-2 border-dashed border-black text-2xl font-extrabold ${ring}`}>
                  +
                  <input type="file" accept="image/*" className="sr-only" aria-label="Add photo"
                    onChange={(e) => { if (e.target.files?.[0]) upload(e.target.files[0]); e.target.value = ""; }} />
                </label>
              );
            })}
          </div>
        </div>
        <div>
          <div className="text-xs font-extrabold tracking-wider">I AM LOOKING TO</div>
          <div className="mt-1 flex">
            {MODES.map(([v, label]) => (
              <button type="button" key={v} onClick={() => setF({ ...f, mode: v })}
                className={`-ml-0.5 min-h-11 flex-1 border-2 border-black px-1 text-xs font-bold uppercase first:ml-0 ${f.mode === v ? "bg-black text-white" : "bg-white"} ${ring}`}>
                {label}
              </button>
            ))}
          </div>
          {exists && f.mode === "have_room" && (
            <Link href="/listing" className={`mt-2 inline-block text-xs font-extrabold tracking-wider underline ${ring}`}>EDIT MY ROOM LISTING</Link>
          )}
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
        <>
          <div className="mt-4 flex items-center justify-between border-t border-black py-3 text-sm font-bold">
            <span>ID: {verified ? "VERIFIED (DEMO)" : "NOT VERIFIED"}</span>
            {!verified && (
              <button onClick={verify} className={`border-2 border-black px-3 py-2 text-xs font-extrabold tracking-wider ${ring}`}>
                VERIFY MY ID
              </button>
            )}
          </div>
          <div className="border-t border-black py-3">
            {!confirmDel ? (
              <button onClick={() => setConfirmDel(true)} className={`text-xs font-extrabold tracking-wider text-signal underline ${ring}`}>
                DELETE MY ACCOUNT
              </button>
            ) : (
              <div className="border-2 border-signal p-3 text-sm font-bold text-signal">
                This deletes your account, profile, photos, matches and chats. It can’t be undone. Type DELETE to confirm.
                <input value={del} onChange={(e) => setDel(e.target.value)} aria-label="Type DELETE"
                  className="mt-2 w-full border-2 border-black p-2 text-black focus:outline-signal" />
                <div className="mt-2 flex gap-2">
                  <button disabled={del !== "DELETE"} onClick={deleteAccount}
                    className={`bg-signal px-3 py-2 text-xs font-extrabold tracking-wider text-white disabled:opacity-40 ${ring}`}>DELETE FOREVER</button>
                  <button onClick={() => { setConfirmDel(false); setDel(""); }}
                    className={`border-2 border-black px-3 py-2 text-xs font-extrabold tracking-wider text-black ${ring}`}>CANCEL</button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
      {msg && <p className="mt-2 text-sm font-bold text-signal">{msg}</p>}
    </main>
  );
}
