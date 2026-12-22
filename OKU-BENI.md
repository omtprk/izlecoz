# Durak

Videoya soru ekleme, çözme ve puanlama sitesi.

## Bilgisayarında dene

1. nodejs.org adresinden Node.js (20 veya üstü) kur.
2. Bu klasörde terminal aç:

       npm install
       npm start

3. Tarayıcıda http://localhost:3000 adresini aç.

Veriler `veri` klasöründe durur. Yedek almak için siteyi durdurup bu klasörü kopyala.

## İnternete aç (Render + Neon)

1. neon.com'da bir proje aç ve bağlantı adresini (`postgresql://...`) kopyala.
2. Bu klasörü bir GitHub deposuna yükle. `node_modules` ve `veri` yüklenmez.
3. render.com'da New > Web Service ile depoyu seç.
   - Build Command: `npm install`
   - Start Command: `npm start`
4. Environment bölümüne şunları ekle:

| Ad | Değer |
| --- | --- |
| `DATABASE_URL` | Neon'dan kopyaladığın adres (kimseyle paylaşma) |
| `ADMIN_EMAIL` | Senin e-postan. Herkesin etkinliğini silebilirsin |
| `MAX_VIDEO_MB` | İsteğe bağlı, tek video sınırı (varsayılan 60) |
| `MAX_USER_MB` | İsteğe bağlı, üye başına video sınırı (varsayılan 200) |

`DATABASE_URL` eklemezsen site açılır ama Render yeniden başlayınca bütün veriler silinir.

Site açılır açılmaz `ADMIN_EMAIL` adresiyle ilk sen üye ol. E-postalar doğrulanmadığı için
o adresle üye olan ilk kişi yönetici olur.

## Şifresini unutan üye

Site e-posta göndermez. Geçici şifreyi sen verirsin:

    npm run sifre -- kisi@ornek.com

Canlı sitede bunu kendi bilgisayarında, `DATABASE_URL` tanımlıyken çalıştır.
Yerel sitede önce siteyi durdur.
