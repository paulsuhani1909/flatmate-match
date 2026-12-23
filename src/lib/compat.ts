export type Listing = {
  owner: string;
  title: string;
  rent: number;
  deposit: number | null;
  available_from: string | null;
  furnished: boolean;
  bills_included: boolean;
  description: string | null;
  photos: string[];
};

export type Mode = "need_room" | "have_room" | "flatshare";

export type Prof = {
  id: string;
  name: string;
  age: number | null;
  role: string | null;
  bio: string | null;
  area: string;
  budget_min: number;
  budget_max: number;
  sleep: number;
  cleaning: number;
  smoking: number;
  pets: number;
  photo_url: string | null;
  photos: string[];
  mode: Mode;
  listing?: Listing | null;
  id_verified: boolean;
};

type K = "sleep" | "cleaning" | "smoking" | "pets";

export const LABELS: Record<K, string[]> = {
  sleep: ["Early bird", "Flexible", "Night owl"],
  cleaning: ["Spotless", "Tidy", "Relaxed"],
  smoking: ["Doesn’t smoke", "Outside only", "Smokes"],
  pets: ["No pets", "Fine with pets", "Has pets"],
};

const cap = (k: string) => k[0].toUpperCase() + k.slice(1);

// Someone offering a room is compared by its rent, everyone else by their budget
export const rangeOf = (x: Prof): [number, number] =>
  x.mode === "have_room" && x.listing ? [x.listing.rent, x.listing.rent] : [x.budget_min, x.budget_max];

export function compat(me: Prof, p: Prof) {
  const d = (a: number, b: number) => Math.abs(a - b);
  const sc = {
    sleep: 100 - 50 * d(me.sleep, p.sleep),
    cleaning: 100 - 50 * d(me.cleaning, p.cleaning),
    smoking: [100, 60, 15][d(me.smoking, p.smoking)],
    pets: me.pets + p.pets === 2 && me.pets !== 1 ? 15 : me.pets === p.pets ? 100 : 80,
  };
  const [a0, a1] = rangeOf(me);
  const [b0, b1] = rangeOf(p);
  const overlap = Math.min(a1, b1) - Math.max(a0, b0);
  const mid = (a0 + a1 + b0 + b1) / 4 || 1;
  const budget = overlap >= 0 ? 100 : Math.max(0, 100 + (overlap / mid) * 300);
  const sameArea = me.area.trim().toLowerCase() === p.area.trim().toLowerCase();
  const score = Math.round(
    (20 * sc.sleep + 20 * sc.cleaning + 15 * sc.smoking + 10 * sc.pets +
      20 * budget + 15 * (sameArea ? 100 : 40)) / 100
  );
  const verdict = score >= 75 ? "Compatible" : score >= 55 ? "Maybe compatible" : "Not compatible";
  const lines = (["sleep", "cleaning", "smoking", "pets"] as K[]).map((k) => ({
    ok: sc[k] >= 80,
    text:
      me[k] === p[k]
        ? `${cap(k)}: both ${LABELS[k][p[k]].toLowerCase()}`
        : `${cap(k)}: you ${LABELS[k][me[k]].toLowerCase()}, they ${LABELS[k][p[k]].toLowerCase()}`,
  }));
  lines.push({ ok: overlap >= 0, text: overlap >= 0 ? "Budgets overlap" : "Budgets don’t overlap" });
  lines.push({
    ok: sameArea,
    text: sameArea ? `Same area: ${p.area}` : `Area: they want ${p.area}, you want ${me.area}`,
  });
  return { score, verdict, lines };
}
