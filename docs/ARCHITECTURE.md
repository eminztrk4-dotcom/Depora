# Teknik mimari

## Teknik mimari önerisi

React + TypeScript, Tailwind CSS, shadcn/ui, Supabase PostgreSQL, Auth ve Storage. İşçi ekranı mobil uyumlu web uygulaması olarak başlayacak. PWA kurulabilirlik sonraki adımdır. GitHub ve Vercel hedef araçlardır. Henüz depo veya yayın oluşturulmuş sayma. n8n isteğe bağlı dış otomasyon içindir. Stok doğruluğunu bir webhook'un çalışmasına bağlama.

Yeni proje için sade bir React uygulaması ve Vite önerilir. Mevcut repo farklıysa önce incele. Sürüm uyumluluğunu kurulumda doğrula. Tek paket yöneticisi ve kilit dosyası kullan. İlk sürümde mikroservis veya ayrı mobil kod tabanı kurma.

### Önerilen dizinler

| Yol | Amaç |
|---|---|
| app/src/features | İşlevlere göre ekran, form ve sorgular |
| app/src/components | Ortak tablo, form, durum ve hata bileşenleri |
| app/src/domain | Saf hesaplar ve birim testleri |
| app/src/lib | Veri bağlantısı ve ortak yardımcılar |
| supabase/migrations | Sıralı ve tekrar kurulabilen veritabanı değişiklikleri |
| supabase/tests | Yetki, kısıt, stok ve eş zamanlılık kontrolleri |
| tests/e2e | Tarayıcıda kullanıcı senaryoları |
| docs/DECISIONS.md | Tarih, karar, gerekçe, seçenek ve etkilenen test |
| docs/PROGRESS.md | Son çalışan sürüm, açık işler ve yeniden başlatma adımları |

## İşlem sınırları

Arayüz önizlemeyi ve kullanıcı girişini yönetir. Kesin rezervasyonu, stok hareketini ve sipariş durumunu veritabanı tek işlemde doğrular. Özet ekranları aynı kayıtlardan hesaplanır. Bağlantı kesilirse işlem anahtarıyla sonucu sorgula.

[Veri modeli](DATABASE.md) · [Erişim kuralları](SECURITY.md)

[Belge dizini](../README.md)
