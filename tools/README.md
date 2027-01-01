# أدوات الموقع

## صفحات الظهور في جوجل

```bash
node tools/seo-build.js
```

بيقرا `data.js` و`store-prices-data.js` ويكتب:

- `p/<id>.html` — صفحة ثابتة لكل عطر (عنوان + وصف + Open Graph + بيانات Product منظمة).
  الصفحة دي هي العنوان اللي جوجل بيفهرسه؛ لينك «افتح العطر في الكتالوج» جوّاها بيرجّع للكتالوج التفاعلي.
- `all.html` — فهرس كل العطور (لينكات داخلية).
- `sitemap.xml` — كل الصفحات.
- `robots.txt` — سماح بالزحف + مكان السايت ماب.
- بلوك JSON-LD في `index.html` بين `<!-- seo:jsonld:start -->` و`<!-- seo:jsonld:end -->`
  (WebSite + Organization + ItemList). متعدّلوش بإيد — السكربت بيكتبه.

شغّله تاني بعد أي إضافة عطور في `data.js`، وبعد أي تحديث لأسعار المتاجر.

ملاحظة: `robots.txt` هنا مكانه جذر المشروع، يعني بيوصل على
`https://el-rebel.github.io/perfume/robots.txt`. جوجل بيقرا `robots.txt` من جذر الدومين بس
(`https://el-rebel.github.io/robots.txt`) وده بتاع جيت هاب مش بتاعنا — فالسايت مفتوح للزحف
افتراضيًا، والسايت ماب بيتسلّم من Google Search Console.
