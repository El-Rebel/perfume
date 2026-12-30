# قارورة Qaroura — الحساب والمزامنة (Firebase)

الموقع بقى فيه تسجيل دخول بالإيميل وكلمة السر، وكل حاجة شخصية بتتزامن مع الحساب على كل الأجهزة:
المفضلة، الرفوف (عندي / جربته / عايزه)، وتقييمك وملاحظتك على كل عطر.

- الكود في `account.js` و `perfume-extras.js` — `index.html` بيحمّلهم بس، و`styles.css` و`app.js` زي ما هما.
- الدخول بيتحفظ في المتصفح، فمش محتاج تسجّل كل مرة.
- اللي مش عامل حساب بيكمل زي الأول بالظبط: مفضلته بتتحفظ على المتصفح بتاعه بس.

## صلاحيات قاعدة البيانات (Firestore Rules)

من [Firebase Console](https://console.firebase.google.com/) ← مشروع `perfume-46fd5` ←
**Firestore Database** ← تاب **Rules**، امسح اللي في الصندوق وحط ده، وبعدين **Publish**:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
    match /perfumes/{perfumeId} {
      allow read: if true;
      allow create, update, delete: if request.auth != null
        && request.auth.token.email == 'ahmedragaey889@gmail.com';
    }
  }
}
```

- `users/{uid}`: كل مستخدم بيقرا ويكتب ملفه هو بس.
- `perfumes`: العطور اللي بتتضاف من الموقع — الكل يقراها، وإنت بس (بإيميل الأدمن) تكتبها.

لو غيّرت إيميل الأدمن، غيّره في مكانين: هنا وفي `perfume-extras.js` (المتغير `ADMIN_EMAIL`)
وفي `account.js` (نفس المتغير).

## إضافة عطر من الموقع

1. سجّل دخول بحساب الأدمن.
2. **حسابي** ← **＋ إضافة عطر جديد**.
3. املا البيانات واختار صورة من الموبايل (بتتصغّر تلقائي قبل الرفع).
4. **إضافة العطر** — الصفحة بتتحدث والعطر بيظهر في الكتالوج للناس كلها.

تعديل أو حذف عطر ضفته: افتح العطر ← **تعديل العطر** / **حذف**.

## شكل البيانات

```
users/{uid} = {
  email, updatedAt,
  favorites: ["id1", "id2"],
  shelves: { have: [], tried: [], want: [] },
  notes: [ { id, text, rating, at } ],
  targets: [ { id, price, at } ]
}

perfumes/{perfumeId} = {
  name, brand, category, family, concentration, image (JPEG مصغّر),
  price, sizeMl, year, seasons, notes, pyramid {top, heart, base},
  inEgypt, isEgyptian, description, createdAt, createdBy
}
```

## الشبيه، عطر اليوم، المقارنة الموسّعة، وهدف السعر

- **الشبيه**: بيتحسب من بيانات الكتالوج نفسها — روابط الميرور (`familyLine` بيبدأ بـ "ميرور لـ")
  ونسبة تشابه النوتات. لو مفيش بديل قريب، الموقع بيقول كده صريح ومش بيخترع بدائل.
- **عطر اليوم**: بيتغيّر كل يوم بنفس العطر لكل الزوار (بيتحسب من تاريخ اليوم).
- **جدول المقارنة**: حتى 4 عطور في جدول واحد، بيتحفظ في المتصفح (`perfume_catalog_compare_v1`).
- **هدف السعر**: رقم بتحطه لكل عطر، والموقع بيقارنه بسعر الكتالوج الحالي. مفيش متابعة أسعار
  لحظية ولا تنبيهات، لأن مفيش مصدر أسعار متصل بالموقع.

## تطبيق على الشاشة الرئيسية

`manifest.json` + `sw.js` + `icons/`. من الموبايل: افتح الموقع ← قايمة المتصفح ←
**إضافة إلى الشاشة الرئيسية**. بيفتح من غير شريط المتصفح، وبيشتغل لو النت قطع.
لو حدّثت الملفات، غيّر رقم `VERSION` في `sw.js` عشان المتصفح ينزّل النسخة الجديدة.

## اختياري: الدومين

لو عايز تفعّل دخول بجوجل بعدين، ضيف `el-rebel.github.io` في
**Authentication** ← **Settings** ← **Authorized domains**.
تسجيل الإيميل وكلمة السر شغال من غير الخطوة دي.
