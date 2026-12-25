# Depora yerel başlangıç

Node.js 24 ve npm 11 ile proje kökünden çalıştırın.

```sh
cd app
npm ci
npm run typecheck
npm test
npm run build
npm run dev
```

Terminaldeki yerel adresi açın. İlk sipariş 8, ikinci 2 panel alır. İkinci siparişin açığı 6, serbest stok 0 olmalıdır. Ctrl+C ile durdurun.
Ortam dosyası gerekmez. .env.example yalnızca boş şablondur. Tarayıcıya gizli anahtar koymayın.
ST-01 saf hesap testi iki bağımsız veritabanı işlemini sınamaz.

## Sprint 02 — Geliştirme hesabı
Giriş ekranı için app/.env.local içine .env.example içindeki iki değişkeni tanımlayın. Depora-Dev URL ve yayımlanabilir anahtar kullanın. Değişiklikten sonra Vite sunucusunu yeniden başlatın. Ayarlar yoksa yalnız yerel panel hesabı kullanılabilir.

Supabase yönetim hesabı ile uygulama hesabı ayrıdır. Yetkili yönetici yalnız Depora-Dev Auth içinde onaylı bir deneme hesabı hazırladıktan sonra supabase/demo_owner.sql dosyasının kopyasında hedef değerini o hesabın UUID değeriyle değiştirebilir. SQL editöründe yalnız geliştirme projesinde çalıştırın. Dosya ilk üyeliği, Örnek Mobilya, Merkez ve Ana Depo kayıtlarını tek işlemde oluşturur. Üyeliği olan kullanıcı için durur. Parolayı ve düzenlenen kopyayı depoya eklemeyin.

Uygulamada e-posta ve parola ile giriş yapın. Çıkışta firma bilgileri temizlenir. Oturumu açık tut seçiliyse aynı tarayıcıda oturum saklanır. Kapalıysa oturum sekmeyle sınırlıdır. Ortak cihazda çıkış yapın. Herkese açık kayıt ve yönetici düzenleme ekranı yoktur.

E-posta bağlantılı ilk girişte uygulamayı npm run dev -- --host localhost --port 3000 --strictPort ile başlatın. Bağlantıyı aynı bilgisayarda açın. Şifreyi kaydedene kadar sayfayı yenilemeyin.


Kod kalitesi kontrolü için app içinde npm run lint çalıştırın.

## Sprint 04 — Kartlar
Yerel örnek firma kayıtları geçicidir. Gerçek firma kartları için parties şemasının kurulması gerekir. Mevcut kartlar kod ve tür ile tanımlanır. Kod ve tür sonradan değişmez. Kaydı silmek yerine pasife alın. CSV için kod ve ad başlıkları zorunlu, telefon ve not isteğe bağlıdır. Birim ve adet sütunları eklenirse boş bırakmayın. Adet stok hareketi oluşturmaz. Tek istekle en çok 500 geçerli kart gönderilir.

app içinde npm run test:db komutu PGlite ile boş bir yerel PostgreSQL ortamında şema ve satır erişim testlerini çalıştırır. Taklit Auth kullanır ve uzak sunucuya bağlanmaz.
