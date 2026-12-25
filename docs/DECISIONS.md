# Karar günlüğü

## Karar statüsü

| Etiket | Anlamı |
|---|---|
| Onaylı | Emin'in seçtiği yön veya açıkça kabul edilen iş kuralı |
| Önerilen | Tasarım denetiminden çıkan varsayılan çözüm. Geri alınabilir ayrıntıları uygularken gerekçeyi kaydet |
| Doğrulanacak | İşletmedeki uygulama ya da kritik teknik tercih sonucu değiştirebilir |
| Sonra | Temel pilotun bitiş koşulu değildir |

Onaylı ana kapsam B, yani dengeli ilk sürüm. Sonraki rakip analiziyle eklenen her başlığı otomatik olarak zorunlu ilk sürüm kapsamına dönüştürme. Kullanıcının özellik hedefini koru, teslim sırasını küçük parçalara ayır. İlk örnek senaryonun sınırlı olması nihai ürünün tek şube, tek ürün veya tek sipariş destekleyeceği anlamına gelmez.

## İlk kayıtlar — 24 Aralık 2026

| Kimlik | Durum | Karar | Gerekçe ve etkisi |
|---|---|---|---|
| K01 | Onaylı | 10–50 çalışanlı mobilya üreticilerine odaklan | Pilot senaryoları siparişe dayalı üretimi kapsar |
| K02 | Onaylı | Dengeli ilk sürüm B | Üretim ve stok birlikte çalışır. Muhasebe ertelenir |
| K03 | Onaylı | Eski sistemi koru, yeni uygulamayı sıfırdan kur | Eski yetki ve stok varsayımlarını taşıma |
| K04 | Onaylı | Çoklu işletme, şube ve depo | Tek şube için otomatik merkez kaydı |
| K05 | Onaylı | Onayda rezervasyon, parti başlangıcında çıkış | Kısmi üretim mümkün, iptalde açık rezervasyon serbest |
| K06 | Onaylı | Beş rol, çoklu rol ve mobil işçi ekranı | Küçük işletmede bir kişi birkaç görev üstlenebilir |
| K07 | Önerilen | Koli, mal kabul, Excel aktarımı ve ayrı teslimler | Rakip incelemesi ve V2 denemesiyle önceliklendirildi |
| K08 | Doğrulanacak | Rezervasyon önceliği, fire ve maliyet yöntemi | Pilot işletmenin gerçek sürecine göre belirle |

## Yeni karar nasıl eklenir?

Kimlik, tarih, durum, sorun, değerlendirilen seçenekler, karar, gerekçe ve etkilenen testleri kaydet. Önceki kararı silmeden hangi kaydın yerini aldığını belirt. Güncel davranışı ilgili konu dosyasına da işle.

[Belge dizini](../README.md)

## 24 Aralık 2026 — Sprint 01

Node 24 yerleşik test çalıştırıcısı ve npm kilidi seçildi. Ek test bağımlılığı gerekmedi. Adet hesabı yalnız önizleme sağlar. Kalıcı ayırma yetkisi veritabanında kalır.
