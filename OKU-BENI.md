# İzleçöz

Videoya soru ekleme, çözme ve puanlama sitesi.

## Bilgisayarında dene

1. nodejs.org adresinden Node.js (20 veya üstü) kur.
2. Bu klasörde terminal aç:

       npm install
       npm start

3. Tarayıcıda http://localhost:3000 adresini aç.

Veriler `veri` klasöründe durur. Yedek almak için siteyi durdurup bu klasörü kopyala.

## Canlı site

- Sayfalar: GitHub Pages, bu deponun `docs` klasöründen yayınlanır. `docs` değişip gönderilince site kendiliğinden güncellenir.
- Üyelik, puanlama ve veriler: Neon'daki `durak` adlı proje (sitenin ilk adı; ziyaretçiler görmez).
- `server.js`, `db.js` ya da `neon.js` değişirse `neon.js` yeniden paketlenip `canli/sunucu.mjs` olarak gönderilmeli,
  `canli/baslatici.mjs` içindeki commit ve SHA-256 değeri güncellenip Neon'a yeniden yüklenmelidir.
- Ayarlar Neon'daki fonksiyonun ortam değişkenlerindedir: `ADMIN_EMAIL`, `MAX_VIDEO_MB`, `MAX_USER_MB`, `MAX_ALL_MB`.
- E-postalar doğrulanmaz. `ADMIN_EMAIL` adresiyle üye olan ilk kişi yönetici olur.

## Şifresini unutan üye

Site e-posta göndermez. Geçici şifreyi sen verirsin:

    npm run sifre -- kisi@ornek.com

Canlı sitede bunu kendi bilgisayarında, `DATABASE_URL` tanımlıyken çalıştır.
Yerel sitede önce siteyi durdur.

## E-posta

Mailler `mail/Kod.gs` dosyasındaki Google Apps Script üzerinden gider. Sunucuda `MAIL_URL` (script'in web adresi),
`MAIL_KEY` (gizli değer; script'te yalnızca SHA-256 özeti durur) ve `SITE_URL` tanımlı olmalı.
`MAIL_URL` yoksa site çalışır ama mail gönderilmez.
