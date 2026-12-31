/**
 * اختبار على صور حقيقية: Tesseract بيقرا الصورة، والمطابقة بتشتغل على اللي اتقرا.
 *
 * ده مش قياس لدقة موديل الرؤية (moondream) — ده بديل: محرك OCR حقيقي على نفس
 * الصور، بيوريني المطابقة بتتصرف إزاي مع نص فيه أخطاء قراية فعلية.
 *
 *   node worker/test/photo-test.mjs <مجلد الصور>
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildIndex, matchText, extractPerfumes } from "../qaroura-vision.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const perfumes = extractPerfumes(fs.readFileSync(path.join(root, "data.js"), "utf8"));
const index = buildIndex(perfumes);
const dir = process.argv[2] || "/tmp/photos";

const EXPECT = {
  "lemale-elixir.jpg": { want: "Le Male Elixir", family: ["le male"] },
  "sauvage-edp.jpg": { want: "Sauvage", family: ["sauvage"] },
  "khamrah.jpg": { want: "Khamrah", family: ["khamrah"] },
  "aventus.jpg": { want: "Aventus", family: ["aventus"] },
  "one-million.jpg": { want: "1 Million", family: ["1 million"] },
  "le-male.jpg": { want: "Le Male", family: ["le male"] },
  "ultra-male.jpg": { want: "Ultra Male", family: ["ultra male"] },
  "bleu-chanel.jpg": { want: "Bleu de Chanel", family: ["bleu de chanel"] },
  "layton.png": { want: "Layton", family: ["layton"] },
  "invictus.jpg": { want: "Invictus", family: ["invictus"] },
  "asad.jpg": { want: "Asad", family: ["asad"] },
  "hawas.jpg": { want: "Hawas", family: ["hawas"] },
  "swy-intensely.jpg": { want: "Stronger With You Intensely", family: ["stronger with you"] },
  "the-one.jpg": { want: "The One for Men", family: ["the one"] }
};

function ocrVariants(file) {
  const base = file.replace(/\.[a-z]+$/i, "");
  const variants = [
    ["-colorspace", "gray", "-resize", "2000x2000", "-normalize"],
    ["-colorspace", "gray", "-resize", "2600x2600", "-normalize", "-sharpen", "0x1"],
    ["-colorspace", "gray", "-resize", "2000x2000", "-normalize", "-threshold", "55%"],
    ["-colorspace", "gray", "-resize", "2000x2000", "-negate", "-normalize", "-threshold", "45%"]
  ];
  let best = "";
  let bestScore = 0;
  variants.forEach((v, i) => {
    const out = `${base}-v${i}.png`;
    try {
      execFileSync("magick", [file, ...v, out], { timeout: 60000, stdio: "ignore" });
      const txt = execFileSync("tesseract", [out, "-", "-l", "eng", "--psm", "3"], {
        encoding: "utf8", maxBuffer: 8 * 1024 * 1024, timeout: 90000, stdio: ["ignore", "pipe", "ignore"]
      });
      const words = (txt.match(/[A-Za-z][A-Za-z'&-]{2,}/g) || []).length;
      const score = words * 10 + txt.length;
      if (score > bestScore) { bestScore = score; best = txt; }
    } catch (e) { /* ignore variant */ }
  });
  return best.trim();
}

const rows = [];
for (const [file, exp] of Object.entries(EXPECT)) {
  const p = path.join(dir, file);
  if (!fs.existsSync(p)) { rows.push({ file, error: "missing" }); continue; }
  const text = ocrVariants(p).trim();
  const matches = matchText(text, index, { limit: 5 });
  const top = matches[0] || null;
  const topName = top ? top.name.toLowerCase() : "";
  const exact = topName === exp.want.toLowerCase();
  const family = top ? exp.family.some((f) => topName.includes(f)) : false;
  rows.push({
    file,
    ocr: text.replace(/\s+/g, " ").slice(0, 90),
    want: exp.want,
    top: top ? top.name + " : " + top.score : "(none)",
    options: matches.slice(1, 4).map((m) => m.name + ":" + m.score),
    exact,
    family,
    auto: !!(top && top.score >= 0.8)
  });
}

const ok = rows.filter((r) => r.family).length;
const exact = rows.filter((r) => r.exact).length;
const auto = rows.filter((r) => r.auto);
const autoRight = auto.filter((r) => r.family).length;
console.log(JSON.stringify({
  photos: rows.length,
  family_correct: ok,
  exact_correct: exact,
  auto_opened: auto.length,
  auto_right: autoRight,
  rows
}, null, 1));
