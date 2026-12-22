// İzleçöz mail gönderici. Yalnızca KEY değerini bilen sunucunun isteğini kabul eder.
function doPost(e) {
  const d = JSON.parse(e.postData.contents);
  const key = PropertiesService.getScriptProperties().getProperty('KEY');
  if (!key || d.key !== key) return reply({ ok: false });
  MailApp.sendEmail({ to: d.to, subject: d.subject, body: d.text, htmlBody: d.html, name: 'İzleçöz' });
  return reply({ ok: true });
}
function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
