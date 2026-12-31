# تشغيل قراية الصور بالسيرفر (Cloudflare Worker)

الموقع ثابت على GitHub Pages، فمفيش سيرفر بتاعه. الخدمة دي صندوق صغير على
Cloudflare بياخد الصورة، يقرا الاسم منها بموديل رؤية، ويرجّع أقرب عطر من كتالوج
الموقع. المفتاح/الحساب بتاع Cloudflare بتاعك إنت، والموقع مش شايف أي مفتاح.

الخطوات دي بتتعمل مرة واحدة، من غير كارت ومن غير فلوس في الحد العادي.

---

## الخطوات (من الداشبورد)

1. **افتح** [dash.cloudflare.com](https://dash.cloudflare.com) واعمل حساب مجاني.
   الحساب المجاني مش بيطلب كارت.

2. **Workers & Pages** → **Create** → **Workers** → **Create Worker**
   (لو ظهرت شاشة "Start with Hello World" اختارها).
   سمّي الـ Worker: `qaroura-vision` → **Deploy**.

3. اضغط **Edit code**. امسح الكود اللي موجود كله، والصق محتوى الملف
   [`worker/qaroura-vision.js`](worker/qaroura-vision.js) كامل، وبعدين **Deploy**.

4. **Settings** → **Bindings** → **Add binding** → اختار **Workers AI** →
   اسم المتغير: `AI` (حرفين كبيرين، بالظبط كده) → **Save** / **Deploy**.

   لو مش لاقي Bindings في Settings: دور في **Settings → Variables and Secrets**
   على زرار **Add binding** — نفس المكان.

5. **اتأكد**: افتح في المتصفح

   ```
   https://qaroura-vision.<اسم-حسابك>.workers.dev/health
   ```

   لازم تشوف:

   ```json
   { "ok": true, "ai_binding": true, "catalog": 506, "catalogUpdated": "2026-12-31", "model": "@cf/meta/llama-3.2-11b-vision-instruct" }
   ```

   - `ai_binding: false` → الخطوة 4 ناقصة أو الاسم مش `AI`.
   - `catalog: null` → السيرفر مش قادر يجيب `data.js` من الموقع (نادر).

5ب. **اتأكد إن الموديل بيقرا فعلاً**: افتح

   ```
   https://qaroura-vision.<اسم-حسابك>.workers.dev/debug
   ```

   المفروض ترجع `"ok": true` وفيها `"text": "LE MALE ELIXIR ..."` وفيها
   `"matches"` فيها Le Male Elixir. لو رجعت `"ok": false`، ابعتلي الرد زي ما هو
   وفيه `attempts` بيقول كل شكل جرّبه وإيه اللي حصل.

6. **ابعت الرابط** (الجزء اللي قبل `/match`، يعني
   `https://qaroura-vision.<اسم-حسابك>.workers.dev`) — بيتحط في سطر واحد في
   `vision-config.js` والموقع يبقى شغال بيه.

7. **اختياري — راقب الاستخدام**: من الداشبورد، **Workers AI** → تشوف عدد
   الـ Neurons المستهلكة اليوم. الحد المجاني 10,000 neurons في اليوم، والبحث
   الواحد بياخد تقريباً 10–20 neurons، يعني في حدود 500–900 بحث يومي مجاناً.
   لو خلص، الخدمة بترفض بلطف والموقع بيرجع للقراية على الجهاز — مش بيتوقف.

---

## اللي بيحصل جوه

- الموقع (`photo-vision.js`) بيبعت الصورة (JPEG مصغّر، أقصى ضلع 1100px) كـ
  `data:image/jpeg;base64,…` على `POST /match`.
- الـ Worker بيبعت الصورة لموديل `@cf/meta/llama-3.2-11b-vision-instruct` بسؤال
  واحد: اقرا الكلام المكتوب على الزجاجة.
- النص اللي رجع بيتطابق مع كتالوج الموقع (بيتسحب من `data.js` نفسه كل نص ساعة،
  فمش محتاج ترفع نسخة من الكتالوج).
- بيرجع أول 5 مطابقات بدرجة ثقة 0–1، والموقع بيفتح صفحة العطر لو الثقة ≥ 0.8،
  أو بيعرض اختيارات.

**ترخيص Meta:** أول مرة تستخدم الموديل، Meta بتطلب موافقة على ترخيصها. الكود
بيبعت الموافقة لوحده (`{"prompt":"agree"}`) لو ظهر خطأ ترخيص، وبعدها بيكمل عادي —
مش محتاج تعمل حاجة.

**الخصوصية:** الصورة بتوصل Cloudflare وبتتبعت للموديل، ومش بتتخزن عندنا.
Cloudflare كاتبة على الموديل ده **Zero data retention**. الموقع بيقول للمستخدم
كده في نفس الشاشة قبل ما يقرا. لو الخدمة مش متظبطة (`endpoint` فاضي)، القراية
بتحصل على جهاز المستخدم بس والصورة مش بتخرج منه.

---

## الحدود (Rate limit)

- 10 قرايات لكل زائر كل 5 دقايق، و40 في اليوم، وسقف 400 قراية للموقع كله في اليوم.
- الأرقام دي بتتغير من متغيرات الـ Worker (Settings → Variables and Secrets):
  `RATE_PER_WINDOW`, `RATE_PER_DAY`, `GLOBAL_PER_DAY`.
- العداد الأساسي في ذاكرة الـ Worker (تقريبي). لو عايزه مشترك بين كل النسخ، اعمل
  **KV namespace** واربطه باسم `RATE_KV` — الكود بيستخدمه لوحده لو موجود.

---

## بديل تقني (wrangler)

```toml
name = "qaroura-vision"
main = "worker/qaroura-vision.js"
compatibility_date = "2026-12-01"

[ai]
binding = "AI"
```

```bash
npx wrangler deploy
```

---

## الاختبارات (بدون حساب Cloudflare)

```bash
node worker/test/match-test.mjs      # مطابقة نص الليبل بالكتالوج
node worker/test/photo-test.mjs DIR  # صور حقيقية + Tesseract
```
