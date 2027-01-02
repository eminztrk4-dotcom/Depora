# Roller, yetkiler ve veri güvenliği

## Rol matrisi

| Rol | Temel işler | Varsayılan sınır |
|---|---|---|
| İşletme sahibi | Yetki, sipariş onayı, maliyet, genel rapor | Kendi işletmesi |
| Üretim sorumlusu | Üretim planı, görev atama, sorun çözme | Yetkili şubeler ve işler |
| Depo sorumlusu | Kabul, transfer, sayım, sevkiyat | Yetkili depolar |
| Satış | Müşteri, teklif, sipariş, teslimat durumu | Maliyet ve personel ücreti kapalı |
| İşçi | Atanan işi başlatma, duraklatma, adet, fotoğraf ve sorun bildirimi | Kendi iş emirleri |

Bir kişi aynı işletmede birden çok rol alabilir. Yetkiler işletmeler arasında birleşmez. İşletme sahibi onay yetkisini devredebilir. Kişisel telefon ve ortak tablet planlıdır. Ortak tablette kişisel PIN, kayıtlı cihaz ve personel oturumu tasarımı doğrulanmadan herkese açık kısa PIN girişi kurma. İş bitiminde önceki çalışanın bilgilerini ekranda bırakma.

### Güvenlik ve veri bütünlüğü

- Kullanıcı girişi ile işletme üyeliğini ayır. Firma seçimini yalnız arayüz değerinden kabul etme. RLS, yani her kaydın kim tarafından okunup değiştirilebildiğini denetleyen politikaları ilk veritabanı çalışmasından itibaren test et.
- Yönetici anahtarı, parola, bağlantı sırrı ve gerçek müşteri verisi istemciye veya Git geçmişine girmesin. Örnek ortam dosyasında sadece değişken adları ve sahte değerler olsun.
- Stok onayı, rezervasyon, üretim çıkışı, üretim girişi ve sevkiyat tek tek atomik işlemler olsun. Hata olursa kısmi kayıt kalmasın. Çakışan işlemler için sabit kilit sırası ve eş zamanlı test kullan.
- Aynı isteğin iki kez gelmesini işlem anahtarıyla yönet. Aynı anahtar ve farklı içerik gelirse çakışmayı bildir. Çift tıklama veya bağlantı tekrarında ikinci stok hareketi oluşmasın.
- Stok hareketini yerinde değiştirme. Düzeltmeyi önceki kayda bağlı ters hareketle kaydet. Bir stok özeti tutuluyorsa hareket toplamıyla düzenli karşılaştır.
- Dosyaları özel alanda sakla. Üyelik, firma ve belge erişimini doğrula. Yükleme türü ve boyutunu sınırla. Ortak cihazda kullanıcı değişince önceki veriyi temizle.
- Çevrimdışı durumda sunucudan yanıt gelmeden işlemi tamamlandı gösterme. İlk pilotta çevrimdışı yazmayı ertele. Özel ekran verilerini ortak tarayıcı önbelleğinde kalıcı tutma.
- Geliştirme, deneme ve canlı ortamları ayır. Kritik değişiklikte önce yedek ve geri dönüş planı hazırla. Geri yüklemeyi ayrı ortamda prova et. Gerçek kullanıcı verisini test verisi yapma.

[YT-01, YT-02 ve YT-03 testleri](TESTS.md) her erişim değişikliğinde yeniden çalıştırılır.

[Belge dizini](../README.md)

## Sprint 02 — Etkin erişim sınırı
Dört tabloda satır düzeyinde güvenlik etkin. Anonim erişim ve istemci yazmaları kapalı. Kullanıcı yalnız kendi aktif üyeliklerini ve ilgili firmaları okur. Şube ve depo için ilgili firmada owner gerekir. worker bu listeleri göremez. Üyelik değişikliği sonraki sorguda denetlenir. Görüntülenmiş verinin anlık iptali uygulanmadı. Oturumu açık tut başlangıçta seçilidir. Oturum seçime göre localStorage veya sessionStorage içinde saklanır. E-posta bağlantısını aynı tarayıcı ve adreste açın. Ortak cihazda çıkış yapılmalıdır. Diğer roller, görev, maliyet ve özel dosya kontrolleri henüz uygulanmadı.


E-posta bağlantısı için kalıcılık yalnız aynı tarayıcıdaki eşleşen, bir saatlik tek kullanımlık tercih kaydıyla açılır. Kayıt bulunamazsa sekme oturumu kullanılır.
Sprint 04 parties politikaları sadece ilgili firmanın aktif owner üyesine okuma ve ekleme izni verir. Güncelleme name, phone, note, active ile sınırlıdır. Silme yetkisi yoktur. Kod ve firma değiştirilemez.

Sprint 05 yerel katalogda aktif firma sahibi kendi firmasını okuyabilir. Kayıt için create_catalog_product üyeliği denetler. Kullanıcılar tablolara doğrudan yazamaz. Başka firmadan parça seçilemez.

Sprint 05 create_catalog_item ve update_catalog_item aktif firma sahibine özeldir. Düzenleme ad ve detaylarla sınırlıdır. Kod, tür, birim ve varyant ilişkileri korunur. Veritabanı fotoğrafın biçim ve uzunluğunu denetler, içeriğini çözmez.

Sprint 06 aktif işletme sahibi kendi firma sürümlerini okuyabilir. save_production_version üyelik, aktif varyant ve firma bağlarını denetler. İstemcinin geçmişi doğrudan değiştirme yetkisi yoktur.

Sprint 07 aktif firma sahibi stok olaylarını okuyabilir. Yazma yalnız post_stock_event üzerinden yapılır. Varyant kilidi iki depoyu kapsar. Negatif serbest stok ve başka referansa ait miktarı bırakma engellenir. Sayımda gerekçe zorunludur. Kullanıcı kimliği oturumdan alınır.

Sprint 08 yerel onay ve okuma aktif firma sahibiyle sınırlıdır. Siparişe ayrılan stok elle serbest bırakılamaz. order-line: öneki sistem için ayrılmıştır.

Sprint 09 yalnız aktif firma sahibi. Firma kapsamı kilitlenir. Kabul aşımı, başka firmaya yazma, aynı isteği farklı içerikle kullanma ve çifte tahsis reddedilir.

Sprint 10 start_batch ve report_work aktif firma sahibini doğrular. batch: çıkışları ve order-line: rezervasyonları manuel müdahaleye kapalıdır.

Sprint 11 işçi sadece kendi görevine list_tasks ve log_task üzerinden erişir. Personel listesi ve atama firma sahibine aittir. Bir çalışanın eşzamanlı iki etkin sayacı olamaz.

Sprint 12 sevkiyat işlemleri firma sahibi denetimi ve firma kilidi kullanır. Uzak doğrulama bekliyor.

Sprint 13 cost_reports yalnız aktif firma sahibine okuma ve ekleme izni verir. Zaman damgasını sunucu atar.


## Depo miktarı görüntüleme
Yalnız firma sahibi aktif işçiye tek depo için okuma izni tanımlar. warehouse_access tablosuna doğrudan erişim kapalıdır. warehouse_balances yalnız hareketi olan varyantların kodunu, birimini ve miktarlarını döndürür. İzin kaldırıldığında sonraki sorgu reddedilen depoyu döndürmez. Önceden açık olan ekranı yenileyin. Üyeliği pasife almak görünümü kapatır, yeniden etkinleştirmeden önce eski izinleri kontrol edin. Fiyatlar ve stok yazma kapsam dışıdır.
