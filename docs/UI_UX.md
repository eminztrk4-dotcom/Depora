# Ekranlar ve kullanıcı deneyimi

## Ekran listesi

| Menü | Temel içerik ve eylem |
|---|---|
| Genel bakış | Geciken işler, yaklaşan teslim, eksikler, sevk bekleyenler, son hareketler, hızlı işlemler |
| Satış | Müşteri kartı, sipariş listesi, yeni sipariş, kalemler, durum geçmişi, kopyalama, PDF, dosya |
| Stok ve depo | Ürün, varyant, hammadde, yarı mamul, mamul, depo, transfer, sayım, düzeltme, fire |
| Tedarik | Eksik malzeme, tedarikçi, fiyat geçmişi, beklenen giriş ve kısmi kabul |
| Üretim | Ürün ağacı, rota, plan, iş emri, tamamlanan miktar, sorun, yeniden işleme |
| İşçi ekranı | Görevlerim, teknik çizim, sayaç, duraklama nedeni, sağlam adet, fire, fotoğraf |
| Sevkiyat | Hazır ürün, paket listesi, araç, çıkış, teslim, eksik veya hasarlı kayıt |
| Raporlar | Ürün ve sipariş maliyeti, satış, stok, üretim süresi, fire, Excel çıktısı |
| Ayarlar | Firma, merkez şube, depolar, çalışanlar, roller, birimler, çalışma takvimi ve numaralandırma |

İlk tasarım yönü yoğun veri içeren sade masaüstü tabloları ve mobil görev kartları. Gerçek arayüzde yükleniyor, ilk kullanım, boş liste, hatalı giriş, erişim yok, bağlantı kesildi, işlem sürüyor ve tekrar dene durumlarını tasarla. Renk yanında metin kullan. Klavye ile işlem, görünen odak ve okunabilir kontrastı kontrol et. İşçi ekranında yönetici menüsü gösterme.

## Sipariş ayrıntısı

Üstte müşteri, sipariş numarası, sorumlu, hedef teslim tarihi ve gecikme nedeni. Her kalemde ürün, varyant, ölçü, sipariş, hazırdan ayrılan, üretim ihtiyacı, sağlam biten, sevk edilen, teslim edilen ve kalan miktar. Altta malzemeler, üretim, paketler, sevkiyatlar, hareket geçmişi ve yetkili kullanıcı için maliyet sekmeleri. Her uyarı ilgili kayda gitsin. Hazır stok, bitmiş üretim ve teslimatı aynı sayaçta toplama.

## Mobil kontrol

320, 360, 768 ve 1366 piksel genişlikte kontrol et. Mobilde tablonun sağındaki işlemleri erişilebilir kartlara dönüştür. İşçi yalnız kendi görevlerini görmeli. İki ayrı sevkiyat varsa her birini ayrı onaylayabilmeli.

[Rol matrisi](SECURITY.md) · [Kabul testleri](TESTS.md)

[Belge dizini](../README.md)
Sprint 03 örnek firma ekranında Atlas Mobilya sahibi ile Çınar Atölyesi işçisi arasında geçiş yapılır. Demo verisi yereldir. Gerçek firma değişiminde de menü Genel bakış ekranına döner.
Gerçek çoklu üyelikte firma seçimi zorunlu. Çıkış üstte görünür. Kalıcı müşteri modülü hazır olana dek müşteri aktarımı ve rezervasyon örneği yalnız yerel demo sahibine gösterilir.
Sprint 03 görünümü zümrüt vurgular, lacivert yazılar ve açık zemin kullanır. Demo sahibinin Genel bakış ekranında sipariş durum kartları listeyi filtreler, satırlar ayrıntı açar. Dönem seçimi üretim grafiğini değiştirir. 850 piksel ve altında menü üst alana taşınır. Örnek sayılar gerçek hesaplara gösterilmez.
Sprint 04 ile firma sahibinin menüsünde müşteri ve tedarikçi kartları açılır. Yalnız örnek firmada geçici veri ve örnek CSV sunulur. Kart düzenleme, arama ve pasife alma desteklenir. Uzak şema yoksa kurulum uyarısı gösterilir.
