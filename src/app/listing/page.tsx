"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

const field =
  "w-full border-0 border-b-2 border-black bg-transparent py-3 text-[15px] font-semibold placeholder:text-neutral-500 focus:border-signal focus:outline-none";
const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal";

type Form = {
  title: string; rent: string; deposit: string; available_from: string; description: string;
  furnished: boolean; bills_included: boolean; active: boolean; photos: string[];
};
const blank: Form = {
  title: "", rent: "", deposit: "", available_from: "", description: "",
  furnished: false, bills_included: false, active: true, photos: [],
};

export default function Listing() {
  const router = useRouter();
  const [uid, setUid] = useState<string | null>(null);
  const [f, setF] = useState<Form>(blank);
  const [exists, setExists] = useState(false);
  const [ready, setReady] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    (async () => {
      const sb = createClient();
      const { data: u } = await sb.auth.getUser();
      if (!u.user) return router.push("/login");
      const { data: p } = await sb.from("profiles").select("mode").eq("id", u.user.id).maybeSingle();
      if (!p || p.mode !== "have_room") return router.push("/profile");
      const { data: l } = await sb.from("listings").select("*").eq("owner", u.user.id).maybeSingle();
      if (l) {
        setExists(true);
        setF({
          title: l.title, rent: String(l.rent), deposit: String(l.deposit ?? ""),
          available_from: l.available_from ?? "", description: l.description ?? "",
          furnished: l.furnished, bills_included: l.bills_included, active: l.active, photos: l.photos ?? [],
        });
      }
      setUid(u.user.id);
      setReady(true);
    })();
  }, [router]);

  async function upload(file: File) {
    if (!uid) return;
    if (!file.type.startsWith("image/")) return setMsg("Choose an image file.");
    if (file.size > 3 * 1024 * 1024) return setMsg("The image must be under 3 MB.");
    const sb = createClient();
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
    const path = `${uid}/room-${Date.now()}.${ext}`;
    const { error } = await sb.storage.from("photos").upload(path, file, { contentType: file.type });
    if (error) return setMsg(error.message);
    const url = sb.storage.from("photos").getPublicUrl(path).data.publicUrl;
    setF((x) => ({ ...x, photos: [...x.photos, url] }));
    setMsg("Photo added. Press Save listing to keep it.");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!uid) return;
    const { error } = await createClient().from("listings").upsert(
      {
        owner: uid, title: f.title.trim(), rent: Number(f.rent),
        deposit: f.deposit ? Number(f.deposit) : null, available_from: f.available_from || null,
        description: f.description.trim() || null, furnished: f.furnished,
        bills_included: f.bills_included, active: f.active, photos: f.photos,
      },
      { onConflict: "owner" }
    );
    if (error) return setMsg(error.message);
    setExists(true);
    setMsg("Listing saved.");
  }

  async function remove() {
    if (!uid) return;
    const { error } = await createClient().from("listings").delete().eq("owner", uid);
    if (error) return setMsg(error.message);
    setF(blank);
    setExists(false);
    setMsg("Listing removed.");
  }

  if (!ready) return <main className="p-5 font-bold">Loading...</main>;

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-5 pt-6">
      <div className="flex justify-between border-b-[3px] border-black pb-1.5 text-xs font-bold">
        <Link href="/profile" className={ring}>← YOU</Link>
        <span>YOUR ROOM</span>
      </div>
      <h1 className="mt-4 text-[40px] font-extrabold leading-none tracking-tight">Your room.</h1>
      <form onSubmit={save} className="mt-3 flex flex-col gap-3">
        <div className="grid grid-cols-4 gap-2">
          {f.photos.map((url, i) => (
            <div key={url} className="relative aspect-square overflow-hidden bg-neutral-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt={`Room photo ${i + 1}`} className="h-full w-full object-cover" />
              <button type="button" aria-label={`Remove room photo ${i + 1}`}
                onClick={() => setF((x) => ({ ...x, photos: x.photos.filter((u) => u !== url) }))}
                className={`absolute right-0 top-0 bg-black px-1.5 text-sm font-extrabold text-white ${ring}`}>×</button>
            </div>
          ))}
          {f.photos.length < 4 && (
            <label className={`grid aspect-square cursor-pointer place-items-center border-2 border-dashed border-black text-2xl font-extrabold ${ring}`}>
              +
              <input type="file" accept="image/*" className="sr-only" aria-label="Add room photo"
                onChange={(e) => { if (e.target.files?.[0]) upload(e.target.files[0]); e.target.value = ""; }} />
            </label>
          )}
        </div>
        <input className={field} required minLength={3} maxLength={80} aria-label="Title" placeholder="TITLE, E.G. SUNNY ROOM IN A 2BHK"
          value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <div className="flex gap-4">
          <input className={field} required type="number" min={0} aria-label="Rent per month" placeholder="RENT / MONTH"
            value={f.rent} onChange={(e) => setF({ ...f, rent: e.target.value })} />
          <input className={field} type="number" min={0} aria-label="Deposit" placeholder="DEPOSIT"
            value={f.deposit} onChange={(e) => setF({ ...f, deposit: e.target.value })} />
        </div>
        <label className="text-xs font-extrabold tracking-wider">
          AVAILABLE FROM
          <input className={field} type="date" value={f.available_from}
            onChange={(e) => setF({ ...f, available_from: e.target.value })} />
        </label>
        {([["furnished", "Furnished"], ["bills_included", "Bills included"], ["active", "Show my listing to others"]] as const).map(([k, label]) => (
          <label key={k} className="flex items-center gap-2 text-sm font-bold">
            <input type="checkbox" checked={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} className="h-4 w-4 accent-black" />
            {label}
          </label>
        ))}
        <textarea className={`${field} resize-none`} rows={3} maxLength={600} aria-label="Description"
          placeholder="DESCRIBE THE ROOM AND THE HOUSE" value={f.description}
          onChange={(e) => setF({ ...f, description: e.target.value })} />
        <button className={`h-14 bg-black text-[15px] font-extrabold uppercase tracking-wider text-white ${ring}`}>Save listing</button>
      </form>
      {exists && (
        <button onClick={remove} className={`mt-3 self-start text-xs font-extrabold tracking-wider text-signal underline ${ring}`}>
          REMOVE LISTING
        </button>
      )}
      {msg && <p className="mt-2 text-sm font-bold text-signal">{msg}</p>}
    </main>
  );
}
