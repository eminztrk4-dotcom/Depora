# Kabul testleri

## Sayısal kabul testleri

Her örnek aksi belirtilmedikçe temiz veriden başlar. Bunlar uygulanacak test tarifleridir. Geçmiş prototip denemeleri yeni uygulamanın bu testlerden geçtiği anlamına gelmez.

### Altın senaryo: Atlas Masa

Bir sipariş, 20 adet ceviz Atlas Masa, birim satış 2.500 TL. Basitleştirilmiş reçete 1 panel, 4 ayak, 16 vida. Başlangıç stokları 16 panel, 120 ayak, 500 vida. Hazır masa yok. Bu senaryoda bir panel bir işlenebilir parça olarak tanımlı. Gerçek levha kesimi için bu oranı genelleme.

| Durum | Panel | Ayak | Vida |
|---|---:|---:|---:|
| Toplam ihtiyaç | 20 | 80 | 320 |
| Onay sonrası ayrılan | 16 | 80 | 320 |
| Onay sonrası serbest | 0 | 40 | 180 |
| 16 masa için hammadde deposundan çıkan | 16 | 64 | 256 |
| Hammadde deposunda kalan | 0 | 56 | 244 |
| Kalan 4 masa için açık rezervasyon | 0 | 16 | 64 |
| 4 panel kabul edilip son parti de çıkınca depoda kalan | 0 | 40 | 180 |

Testte açıkça seçilen politika, eksik siparişin stokta bulunan diğer bileşenlerini de ayırmaktır. Bu politika başka işlerin gereksiz beklemesine neden olabilir. Pilot görüşmesinde öncelik değiştirme ve rezervasyon serbest bırakma yetkisini kontrol et.

1. Siparişi taslakta kaydet. Stok değişmesin. Toplam satış 50.000 TL görünsün.
2. Onayla. Sistem 4 panel eksik desin. Sunucu aynı onayı tekrar alırsa ikinci kez malzeme ayırmasın.
3. 16 adetlik işi başlat. 8 sağlam kesim bildir. 9 adet bantlama reddedilsin, 8 adet kabul edilsin. İlk partinin kalanını bitir.
4. 16 ürünü paketle. Önce 12 sonra 4 ürün için farklı sevkiyat belgeleri oluştur. İkisi de yoldayken hazır miktar 0, yolda 16, teslim 0 olsun.
5. Yalnız ilk seferi teslim et. Teslim 12, yolda 4, henüz sevk edilmeyen 4, toplam teslim edilmemiş 8 olsun. Sipariş açık kalsın. V2 bu ayrımı yapamadı. Bu hata için kalıcı regresyon testi yaz.
6. İkinci seferi teslim et. Teslim 16, kalan 4 olsun. Kalan 4 paneli teslim al, ayır, son üretimi ve üçüncü sevkiyatı tamamla. Son teslimden önce kapanış yapma.
7. Sayfayı yenile ve farklı kullanıcıyla aç. Yetkisi dahilinde aynı miktarlar ve ayrı sevkiyat geçmişi görülsün.

### Ek test matrisi

| Kimlik | İşlem | Beklenen sonuç |
|---|---|---|
| ST-01 | 10 panel varken iki kullanıcı aynı anda 8'er panel ister | Toplam ayrılan 10'u aşmaz. İlk işlem 8 alırsa ikincisi en çok 2 alır ve 6 açık görür |
| ST-02 | Çift tıklamayla aynı 4 panel kabulü gönderilir | Stok yalnız 4 artar. İkinci yanıt ilk kaydı gösterir |
| ST-03 | Depodan 6 çıkış yapılırken hedef depoda hata olur | Tamamlanmamış transfer nedeniyle kayıp stok oluşmaz |
| ST-04 | 20 siparişte 8 uygun hazır ürün var | 8 mamul ayrılır. Üretim ihtiyacı 12 olur |
| ST-05 | 100 ihtiyaç, 60 serbest, aynı iş için zamanında yolda 30 | Yeni alım 10. Şu anda fiziksel kullanılabilir miktar 60 |
| ST-06 | Başlamamış 5 ürün iptal edilir | Yalnız o miktara bağlı açık rezervasyonlar bırakılır |
| ST-07 | Üretime verilen 10 panelin 8'i kullanılır, 1'i fire ve 1'i iade | Depoda net azalma 9. Kullanılan ve fire toplamı ikinci kez düşmez |
| UR-01 | 10 masa için 4 hazır tabla var | Yalnız 6 tablanın alt reçetesi açılır |
| UR-02 | A içinde B, B içinde A tanımlanır | Döngü açık mesajla reddedilir |
| UR-03 | Eski sipariş sonrası reçete 16 vidadan 18'e çıkar | Eski sipariş 16 ile kalır. Yeni sipariş 18 kullanır |
| UR-04 | 8 parça işlendi, 1 fire, 1 yeniden işleme | Sonraki aşamaya 6 sağlam parça geçebilir |
| UR-05 | 09.00–11.00 arasında 30 dakika duraklama | Net 90 dakika. Saatlik 200 TL ile 300 TL işçilik |
| SV-01 | Üç koliden yalnızca ikisi hazır | Eksik koli adı görünür, tam teslim onaylanmaz |
| SV-02 | 12 adetlik sevkiyata 13 adet teslim girilir | İşlem reddedilir, diğer seferlerden miktar alınmaz |
| SV-03 | 20 masa teslim, aynı siparişte 40 sandalyenin 39'u teslim | Tüm sipariş açık kalır |
| YT-01 | Firma A üyesi firma B kaydına doğrudan erişmeye çalışır | Okuma ve yazma engellenir, satır veya özel dosya dönmez |
| YT-02 | İşçi maliyet raporuna veya başka çalışanın görevine erişir | Hassas veri dönmez, yetkisiz güncelleme yapılmaz |
| YT-03 | Aynı kullanıcı iki firmada farklı rol alır | Firma değişiminde eski yetkiler ve önbellek taşınmaz |
| AK-01 | İçe aktarımda eksik birim, mükerrer kod, geçersiz adet var | Satır ve hata nedeni görünür. Önizleme kalıcı kayıt oluşturmaz |
| UX-01 | Mobil bağlantı üretim bildirirken kesilir | Kesinleşmemiş işlem başarılı görünmez. Yeniden denemede çift kayıt oluşmaz |

## Sonuç kaydı

Her koşuda test kimliği, ortam, tarih, beklenen ve gözlenen değer, sonuç ve varsa hata kaydını [PROGRESS.md](PROGRESS.md) içinde belirt. ST-01 için saf hesap testi ile iki bağımsız bağlantının yarıştığı veritabanı testini ayrı raporla.

[Belge dizini](../README.md)

### ST-01 yerel kontrol

app içinde npm test sıralı panel hesabını sınar. İki bağımsız bağlantıyla yarış testi açık. [Sonuçlar](PROGRESS.md)

## Sprint 02 — Tekrar kontrolü
Depora-Dev SQL editöründe supabase/tests/tenant_access.sql dosyasını tek işlem olarak çalıştırın. Hata olmadan rollback beklenir. YT-01 ve YT-03 kapsamında anonim, aktif, pasif, çift firma, işçi, yasak yazma ve çapraz şube ilişkisini denetler. Tarayıcıda bir firmada owner, diğerinde worker olan kullanıcıyla firma değiştirin. Önceki depo kaybolmalı. Çıkışta giriş formu görünmeli. YT-02 maliyet ve görev kapsamı beklemede.
25 Aralık 2026 — UR-01 aynı yarı mamulün stokunu bir kez tüketir. ST-03 aynı işlemde değişen miktarı, hedefi ve eksik hareket çiftini reddeder. SV-02 toplam sevk aşımını, mükerrer sefer kimliğini ve tutarsız teslim geçmişini reddeder.
Sprint 04 için app dizininden npm run test:db çalıştırın. supabase/tests/parties.sql farklı firmalar, aynı kod, izinli ve yasak güncellemeler, pasif üyelik, işçi ve anonim erişimi rollback ile sınar.

Sprint 05 için app içinde node tests/catalog.browser.mjs komutuyla kurulu Edge üzerinde 320, 360, 768, 1366 px demo testi çalışır. Ürün oluşturma, fotoğraf, kategori arama, fiyat, minimum stok, düzenleme, pasif parça, yeniden etkinleştirme ve işçi menüsü kontrol edilir.

Sprint 06 catalog.browser.mjs reçete, rota ve kesim sürümlerini de sınar. 10 masa ve 4 hazır tabla için örnek hesap 6 panel ve 160 vida verir. production_versions.sql döngü, firma, rol, sabit sürüm ve miktar kurallarını sınar.

Sprint 07 stock_events.sql yerel ve uzak tek işlem testidir. ST-01 için ayrıca iki farklı kullanıcıyla aynı depoda aynı varyanta paralel 8+8 isteği gönderilir. 10 fiziksel, 10 ayrılan, 0 serbest ve 6 eksik beklenir. catalog.browser.mjs dört ekran genişliğinde stok akışını da sınar.

Sprint 08 sales_orders.sql sipariş bağlantısı, tekrar, firma ayrımı ve sıralı tahsisi denetler. planning.test.ts hazır ürün ve çok seviyeli malzeme sınırını, catalog.browser.mjs iki siparişin aynı stoktan ayrılmasını sınar. İki bağımsız oturum testi ayrıca gereklidir.

Sprint 09 purchasing.sql ve purchasing.test.ts 10 birimden 6 kabul, 4 açık, gecikme, tekrar ve fazla kabulü kapsar. Edge testinde bağımsız alım, Depora-Dev üzerinde siparişe bağlı alım sınandı.

Sprint 10 production_batches.sql ve planning.test.ts 20/16 başlangıç, 8/9 sınırı, çift istek, yetki ve stok mutabakatını sınar. Edge testi ikinci adım başlangıcını da kapsar.

Sprint 11 worker_tasks.sql YT-02 ve UR-04 yetki, tekrar, duraklama ve miktar sınırlarını kapsar. planning.test.ts mola düşümünü, catalog.browser.mjs atama ve işçi bildirimini sınar.

Sprint 12 yerel 12+4 teslim, iade ile yeniden açılma ve tekrar sevk denetimi geçti. Edge 320/360/768/1366 eksik koli engeli ve teslimat geçti.

Sprint 13 cost.test.ts geçmiş fiyat, eksik gider ve sıfır satış kontrolleri, cost_reports.sql yetkiler ve Edge geçmiş rapor kontrolü geçti.
