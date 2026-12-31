/**
 * اختبار المطابقة — من غير نت ومن غير حساب Cloudflare.
 *
 *   node worker/test/match-test.mjs            # كل الحالات
 *   node worker/test/match-test.mjs --mode A   # نوع واحد
 *
 * بيقيس الطبقة اللي أنا كاتبها (تحويل نص الليبل لعطر من الكتالوج).
 * مش بيقيس دقة موديل الرؤية نفسه — ده محتاج الحساب بتاع صاحب الموقع.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildIndex, matchText, extractPerfumes } from "../qaroura-vision.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const js = fs.readFileSync(path.join(root, "data.js"), "utf8");
const perfumes = extractPerfumes(js);
const index = buildIndex(perfumes);

const argMode = (process.argv.find((a) => a.startsWith("--mode=")) || "").split("=")[1];

/* ---------- عشوائية ثابتة عشان النتايج تتكرر ---------- */
function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWord(w, rand) {
  if (w.length < 4) return w;
  const i = 1 + Math.floor(rand() * (w.length - 2));
  const j = Math.min(w.length - 1, i + 1);
  return w.slice(0, i) + w[j] + w[i] + w.slice(j + 1);
}

const NOISE_TAIL = ["EAU DE PARFUM", "EAU DE TOILETTE", "100 ML", "NATURAL SPRAY", "MADE IN FRANCE", "3.4 FL.OZ"];
const CONC_TAIL = { edp: "EAU DE PARFUM", edt: "EAU DE TOILETTE", parfum: "PARFUM", extrait: "EXTRAIT DE PARFUM", elixir: "ELIXIR", cologne: "COLOGNE" };

function caseLabel(p, kind, rand) {
  const brand = p.brandEn || p.brand || "";
  const name = p.name;
  const tail = [];
  const conc = (p.concentration || "").toLowerCase();
  if (CONC_TAIL[conc] && kind !== "nameOnly") tail.push(CONC_TAIL[conc]);
  if (p.sizeMl) tail.push(p.sizeMl + " ML");
  if (rand() > 0.6) tail.push(NOISE_TAIL[Math.floor(rand() * NOISE_TAIL.length)]);

  if (kind === "full") return [brand, name, ...tail].filter(Boolean).join("\n");
  if (kind === "nameOnly") return name;
  if (kind === "upper") return [brand, name, ...tail].filter(Boolean).join("\n").toUpperCase();
  if (kind === "oneline") return [brand, name, ...tail].filter(Boolean).join(" ").toUpperCase();
  if (kind === "glued") return [brand, name].filter(Boolean).join(" ").toUpperCase().replace(/\s+/g, "") + "\n100ML";
  if (kind === "arabicBrand") return [p.brand || brand, name, ...tail].filter(Boolean).join("\n");
  if (kind === "noisy") {
    const words = [brand, name].filter(Boolean).join(" ").split(/\s+/);
    const kept = words.map((w) => (rand() > 0.35 ? shuffleWord(w, rand) : w));
    if (kept.length > 2 && rand() > 0.5) kept.splice(1 + Math.floor(rand() * (kept.length - 1)), 1);
    return (kept.join(" ") + "\n" + tail.join("\n")).toUpperCase();
  }
  if (kind === "nameMissingWord") {
    const words = name.split(/\s+/);
    if (words.length < 3) return [brand, name].filter(Boolean).join("\n").toUpperCase();
    words.splice(1 + Math.floor(rand() * (words.length - 1)), 1);
    return [brand, words.join(" ")].filter(Boolean).join("\n").toUpperCase();
  }
  return name;
}

/* ---------- تشغيل ---------- */
function runCase(kind, seed, filter) {
  const rand = rng(seed);
  const results = [];
  for (const p of perfumes) {
    if (filter && !filter(p)) continue;
    const text = caseLabel(p, kind, rand);
    const matches = matchText(text, index, { limit: 5 });
    const expected = new Set([p.id]);
    // لو الكتالوج فيه أكتر من عطر بنفس الاسم، أي واحد منهم صح
    for (const q of perfumes) if (q.name === p.name) expected.add(q.id);
    const top1 = matches[0] && expected.has(matches[0].id);
    const top3 = matches.slice(0, 3).some((m) => expected.has(m.id));
    const auto = matches[0] && matches[0].score >= 0.8;
    results.push({
      id: p.id, name: p.name, brand: p.brandEn, text, expected: [...expected],
      got: matches.slice(0, 3).map((m) => m.name + ":" + m.score), top1: !!top1, top3: !!top3, auto: !!auto
    });
  }
  return results;
}

function summarize(label, results) {
  const n = results.length;
  const t1 = results.filter((r) => r.top1).length;
  const t3 = results.filter((r) => r.top3).length;
  const auto = results.filter((r) => r.auto);
  const autoRight = auto.filter((r) => r.top1).length;
  const correctNotAuto = results.filter((r) => r.top1 && !r.auto).length;
  const wrongAuto = auto.filter((r) => !r.top1);
  return {
    label,
    cases: n,
    top1: t1, top1_pct: +(100 * t1 / n).toFixed(1),
    top3: t3, top3_pct: +(100 * t3 / n).toFixed(1),
    auto_opened: auto.length,
    auto_precision_pct: auto.length ? +(100 * autoRight / auto.length).toFixed(1) : null,
    auto_recall_pct: n ? +(100 * autoRight / n).toFixed(1) : null,
    correct_but_shown_as_options: correctNotAuto,
    wrong_auto_examples: wrongAuto.slice(0, 6).map((r) => ({ text: r.text.replace(/\n/g, " | ").slice(0, 70), got: r.got[0], want: r.name })),
    top1_misses: results.filter((r) => !r.top1).slice(0, 8).map((r) => ({ text: r.text.replace(/\n/g, " | ").slice(0, 70), got: r.got, want: r.name }))
  };
}

/* ---------- حالات سلبية ---------- */
const NEGATIVE = [
  "", "   ", "BOTTLE", "hello world", "100 ML", "EAU DE PARFUM", "MADE IN FRANCE",
  "zzzz", "qqqq wwww", "FRAGILE", "PERFUME", "SPRAY", "2026", "12", "M L", "GIFT SET"
];

function negatives() {
  return NEGATIVE.map((t) => {
    const m = matchText(t, index, { limit: 3 });
    return { text: t, top: m[0] ? m[0].name + ":" + m[0].score : "(none)", auto: !!(m[0] && m[0].score >= 0.8) };
  });
}

/* ---------- تفكيك العيلة: نص فيه اسم العيلة بس ---------- */
function familyCases() {
  const byPrefix = new Map();
  for (const p of perfumes) {
    const first = p.name.split(/\s+/)[0].toLowerCase();
    if (!byPrefix.has(first)) byPrefix.set(first, []);
    byPrefix.get(first).push(p);
  }
  const out = [];
  for (const [first, group] of byPrefix) {
    if (group.length < 3) continue;
    const shortest = group.slice().sort((a, b) => a.name.length - b.name.length)[0];
    const matches = matchText(shortest.name, index, { limit: 5 });
    const top = matches[0];
    out.push({
      family: first, n: group.length, query: shortest.name,
      got: matches.slice(0, 3).map((m) => m.name + ":" + m.score),
      top1_is_shortest: !!(top && group.some((g) => g.id === top.id && g.name === shortest.name)),
      auto: !!(top && top.score >= 0.8)
    });
  }
  return out;
}

const modes = argMode ? [argMode] : ["full", "upper", "oneline", "glued", "arabicBrand", "nameOnly", "noisy", "nameMissingWord"];
const report = { catalog: perfumes.length, index: index.items.length, modes: [] };
for (const kind of modes) {
  report.modes.push(summarize(kind, runCase(kind, 12345)));
}
report.negatives = negatives();
report.families = familyCases();
report.family_summary = {
  families: report.families.length,
  top1_is_base_name: report.families.filter((f) => f.top1_is_shortest).length,
  auto_opened: report.families.filter((f) => f.auto).length,
  problems: report.families.filter((f) => !f.top1_is_shortest).slice(0, 10)
};

console.log(JSON.stringify(report, null, 1));
