// İzleçöz mail gönderici. Yalnızca gizli anahtarı bilen sunucunun isteğini kabul eder.
// Burada anahtarın kendisi değil, SHA-256 özeti durur.
const OZET = 'c6d7c2110b4efe97e83c91f973e0d609be57181a00ada82efa52ce4bb162ab4b';

function doPost(e) {
  const d = JSON.parse(e.postData.contents);
  const h = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(d.key))
    .map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
  if (h !== OZET) return reply({ ok: false });
  MailApp.sendEmail({ to: d.to, subject: d.subject, body: d.text, htmlBody: d.html, name: 'İzleçöz' });
  return reply({ ok: true });
}
function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
