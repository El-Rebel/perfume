/*!
 * إعدادات القراية بالسيرفر.
 *
 * endpoint = رابط الـ Cloudflare Worker بعد ما تعمله Deploy.
 * سايبه فاضي = الموقع بيقرا الصور على الجهاز زي ما هو، ومفيش أي حاجة بتتبعت.
 * لما تحط الرابط، القراية بتبقى على السيرفر (أدق)، ولو السيرفر وقع بيرجع
 * تلقائي للقراية على الجهاز.
 *
 * مثال:
 *   endpoint: "https://qaroura-vision.username.workers.dev"
 */
window.QAROURA_VISION = {
  endpoint: "https://qaroura-vision.ahmedragaey889.workers.dev",
  model: "llama 3.2 vision"
};
