# الحساب والمزامنة (Firebase)

الموقع بقى فيه تسجيل دخول بالإيميل وكلمة السر، ومفضلتك بتتزامن مع حسابك على كل الأجهزة.

- الكود كله في `account.js` — `index.html` بيحمّله بسطر واحد، و`styles.css` و`app.js` زي ما هما.
- الدخول بيتحفظ في المتصفح، فمش محتاج تسجّل كل مرة.
- اللي مش عامل حساب بيكمل زي الأول بالظبط: مفضلته بتتحفظ على المتصفح بتاعه بس.

## خطوة لازمة مرة واحدة: صلاحيات قاعدة البيانات

مزامنة المفضلة محتاجة قاعدة بيانات Firestore مسموح لها بقراءة وكتابة بيانات كل مستخدم لوحده.

1. افتح [Firebase Console](https://console.firebase.google.com/) واختار مشروع `perfume-46fd5`.
2. من القايمة: **Firestore Database** ← تاب **Rules**.
3. امسح اللي مكتوب وحط ده مكانه:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

4. دوس **Publish**.

القواعد دي بتخلي كل مستخدم يقرا ويكتب مستنده هو بس (`users/{uid}`)، والباقي كله مقفول.
مش بتنتهي بعد فترة زي وضع التجربة.

## اختياري: الدومين

لو عايز تفعّل دخول بجوجل بعدين، ضيف `el-rebel.github.io` في
**Authentication** ← **Settings** ← **Authorized domains**.
تسجيل الإيميل وكلمة السر شغال من غير الخطوة دي.

## شكل البيانات

```
users/{uid} = {
  favorites: ["id1", "id2", ...],
  email: "name@example.com",
  updatedAt: <server timestamp>
}
```
