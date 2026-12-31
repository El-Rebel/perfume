/**
 * اختبار الـ Worker نفسه من غير Cloudflare: بننادي الـ fetch handler بـ env مزيف
 * فيه AI بيرجع نص ثابت. بيختبر التوجيه، CORS، حدود الاستخدام، والتحقق من الصورة.
 *
 *   node worker/test/worker-test.mjs
 */
import worker from "../qaroura-vision.js";

const IMG = "data:image/jpeg;base64," + Buffer.from("fake-jpeg-bytes").toString("base64");
let calls = 0;
let answer = "JEAN PAUL GAULTIER\nLE MALE ELIXIR\nEAU DE PARFUM";

const env = {
  AI: {
    async run(model, input) {
      calls++;
      if (!model.startsWith("@cf/moondream/")) throw new Error("unexpected model " + model);
      if (!input || (!input.image && !input.question)) throw new Error("bad input");
      return { answer, model, shape: typeof input.image === "string" ? "string" : "other" };
    }
  }
};

function req(path, opts) {
  return new Request("https://qaroura-vision.example.workers.dev" + path, opts);
}

const out = { steps: [] };

function rec(name, data) {
  out.steps.push(Object.assign({ name }, data));
}

/* 1) الصحة */
let r = await worker.fetch(req("/health"), env);
let j = await r.json();
rec("health", { status: r.status, ok: j.ok, catalog: j.catalog, updated: j.catalogUpdated, binding: j.ai_binding, model: j.model });

/* 2) CORS preflight */
r = await worker.fetch(req("/match", { method: "OPTIONS", headers: { Origin: "https://el-rebel.github.io" } }), env);
rec("preflight", { status: r.status, allow: r.headers.get("access-control-allow-origin") });

/* 3) قراية ناجحة */
r = await worker.fetch(req("/match", {
  method: "POST",
  headers: { Origin: "https://el-rebel.github.io", "Content-Type": "application/json", "CF-Connecting-IP": "1.2.3.4" },
  body: JSON.stringify({ image: IMG })
}), env);
j = await r.json();
rec("match", { status: r.status, ok: j.ok, text: (j.text || "").slice(0, 40), top: j.matches && j.matches[0], n: (j.matches || []).length, cors: r.headers.get("access-control-allow-origin") });

/* 4) صورة غلط */
r = await worker.fetch(req("/match", {
  method: "POST",
  headers: { "Content-Type": "application/json", "CF-Connecting-IP": "1.2.3.5" },
  body: JSON.stringify({ image: "not-an-image" })
}), env);
j = await r.json();
rec("bad_image", { status: r.status, error: j.error });

/* 5) مفيش AI binding */
r = await worker.fetch(req("/match", {
  method: "POST",
  headers: { "Content-Type": "application/json", "CF-Connecting-IP": "1.2.3.6" },
  body: JSON.stringify({ image: IMG })
}), {});
j = await r.json();
rec("no_binding", { status: r.status, error: j.error });

/* 6) حد الاستخدام */
const codes = [];
for (let i = 0; i < 13; i++) {
  const rr = await worker.fetch(req("/match", {
    method: "POST",
    headers: { "Content-Type": "application/json", "CF-Connecting-IP": "9.9.9.9" },
    body: JSON.stringify({ image: IMG })
  }), env);
  codes.push(rr.status);
}
rec("rate_limit", { codes, first429: codes.indexOf(429), retryAfter: null });

/* 7) نص مش مقروء → مفيش مطابقات بس رد سليم */
answer = "lll ~~ 22 ##";
r = await worker.fetch(req("/match", {
  method: "POST",
  headers: { "Content-Type": "application/json", "CF-Connecting-IP": "7.7.7.7" },
  body: JSON.stringify({ image: IMG })
}), env);
j = await r.json();
rec("unreadable", { status: r.status, ok: j.ok, matches: (j.matches || []).length, text: j.text });

/* 8) الموديل بيرمي → 502 */
const badEnv = { AI: { async run() { throw new Error("model down"); } } };
r = await worker.fetch(req("/match", {
  method: "POST",
  headers: { "Content-Type": "application/json", "CF-Connecting-IP": "8.8.8.8" },
  body: JSON.stringify({ image: IMG })
}), badEnv);
j = await r.json();
rec("model_down", { status: r.status, error: j.error, message: (j.message || "").slice(0, 60) });

out.modelCalls = calls;
console.log(JSON.stringify(out, null, 1));
