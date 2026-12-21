"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const field =
  "w-full border-0 border-b-2 border-black bg-transparent py-3 text-[15px] font-semibold placeholder:text-neutral-500 focus:border-signal focus:outline-none";
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal";

export default function Login() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    const supabase = createClient();
    const { error } =
      mode === "signup"
        ? await supabase.auth.signUp({ email, password })
        : await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) {
      setMsg(error.message);
      return;
    }
    router.push("/discover");
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-5 pb-6 pt-6">
      <div className="flex justify-between border-b-[3px] border-black pb-1.5 text-xs font-bold">
        <span>FLATMATES</span>
        <span>{mode === "signup" ? "01 / SIGN UP" : "01 / LOG IN"}</span>
      </div>
      <h1 className="mt-10 text-[54px] font-extrabold leading-[0.95] tracking-tighter">
        Live with people who <span className="text-signal">live like you.</span>
      </h1>
      <p className="mt-4 text-[15px] leading-snug">
        Match on budget, area, sleep, cleaning, smoking and pets.
      </p>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-3">
        <input type="email" required aria-label="Email" placeholder="EMAIL" value={email}
          onChange={(e) => setEmail(e.target.value)} className={field} />
        <input type="password" required minLength={8} aria-label="Password"
          placeholder="PASSWORD, 8 OR MORE CHARACTERS" value={password}
          onChange={(e) => setPassword(e.target.value)} className={field} />
        <button disabled={busy}
          className={`mt-2 h-14 bg-black text-[15px] font-extrabold uppercase tracking-wider text-white disabled:opacity-50 ${focus}`}>
          {busy ? "Please wait" : mode === "signup" ? "Create account" : "Log in"}
        </button>
      </form>
      {msg && <p className="mt-3 text-sm font-bold text-signal">{msg}</p>}
      <button type="button" onClick={() => setMode(mode === "signup" ? "login" : "signup")}
        className={`mt-5 text-center text-[13px] font-extrabold uppercase tracking-wider underline ${focus}`}>
        {mode === "signup" ? "I already have an account" : "Create an account"}
      </button>
      <p className="mt-auto border-t-[3px] border-black pt-3 text-xs font-bold">
        ID CHECKS AND A FIRST MEETING BEFORE YOU SIGN.
      </p>
    </main>
  );
}
