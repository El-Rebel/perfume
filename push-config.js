/*!
 * إعدادات إشعارات السعر (Web Push).
 *
 * endpoint = رابط الـ Worker اللي بيخزّن المتابعات ويبعت الإشعارات.
 * publicKey = المفتاح العام لـ VAPID (نفسه اللي في أسرار الـ Worker).
 * لو الاتنين فاضيين، الموقع بيرجع لمتابعة السعر على الجهاز زي الأول،
 * من غير أي إشعار برة المتصفح.
 */
window.QAROURA_PUSH = {
  endpoint: "https://qaroura-alerts.ahmedragaey889.workers.dev",
  publicKey: "BMg8KoiLs62jmfXuTEzumSDkSBJsGwY1R6i_Xmf0w3LmViQHx8ZrbeNyg5t_EP9LMQISUqo4FCRJm38nrp6buOM"
};
