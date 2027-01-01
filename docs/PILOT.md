# Sprint 15 | Paralel pilot kontrol kaydı

## Yerel kanıt

app içinde npm run test:restore iki geçici PGlite örneği kullanır. İlkinde yapay firma, yetki ve sevkiyat senaryoları oluşturulur. Yedek alındıktan sonra kaynak müşteri adı değiştirilir. İkinci örnek yalnız yedekten açılır. auth ve public tabloları yedek anındaki satırlarla karşılaştırılır. Sipariş, satır, stok hareketi, parti, sevkiyat ve teslim kayıtlarının dolu olması şarttır. İki sahip, işçi ve anonim erişim yeniden sınanır. Yerel prova geçti. Gerçek Supabase yedeği, kimlik hizmeti ve harici dosyalar bu provanın dışında.

## Saha kaydı

Pilot işletme, sorumlu, tarih ve karşılaştırma dönemi henüz belirlenmedi. Mevcut işleyiş paralel devam eder. Buraya kişisel veri, anahtar veya gerçek yedek eklemeyin.

| Görev | Karşılaştırılacak sonuç | Saha kanıtı |
| --- | --- | --- |
| Sahip iki sipariş girer | 10 serbest, 8+8 talep, 10 ayrılmış, 6 açık, 0 serbest. Tekrarda hareket sayısı sabit | Bekliyor |
| Depo kısmi mal kabul eder | Fiziksel stok yalnız gelen kadar artar. Yoldaki bakiye ayrı kalır | Bekliyor |
| İşçi görevi durdurup sürdürür | Duraklama hariç süre, sağlam, fire ve yeniden işleme ayrı. Başka görev ve maliyet görünmez | Bekliyor |
| Depo iki sefer hazırlar | Eksik koli sevki engeller. 12 ve 4 ayrı teslim edilir. Tek stok çıkışı her sefer için doğrulanır | Bekliyor |
| Sahip maliyeti karşılaştırır | Fiyat değişse de önceki rapor sabit. Değerleme, fire, gider payı ve rezervasyon önceliği K08 için kaydedilir | Bekliyor |
| Yetkili geri yüklemeyi sınar | Ayrı izinli hedefe geri yükleme, satır ve miktar mutabakatı, oturumlar ve firma ayrımı. Süre ve son kurtarılabilen kayıt kaydedilir | Bekliyor |

Her satırda beklenen ve görülen sonuç, sorumlu rol, tarih, sapma ve tekrar testi kaydedilir. Veri kaybı, firma sızıntısı veya çift harekette pilot işlemlerini durdurun. Mevcut işleyişten devam edin, etkilenen kayıtları koruyun ve mutabakat bitmeden tekrar aktarmayın. Canlıya geçiş ayrıca karar gerektirir.

## Depora-Dev teknik provası
Sahip, işçi, pasif üye ve diğer firma sahibi ile gerçek oturumlar açıldı. Altı anonim istek reddedildi. İşçi yalnız atanan görevi gördü. Duraklama ve devam geçti, tekrar bildirimi miktarı artırmadı. Başlamayan adımda sağlam bildirimi reddedildi. Başlatılınca tekrar kabul tek kayıt üretti.

16 hazır ürün için iki eşzamanlı 12 talebinden biri kabul edildi. Eksik koli engellendi. 12 ve 4 tesliminde iki stok çıkışı doğrulandı. Yeni oturumda teslim ve maliyet geçmişi korundu. Yetkisiz maliyet erişimi engellendi. Temizlik sonrası test kullanıcıları, oturumları, firmaları ve işlem kayıtları sıfır. Saha ve uzak yedek provası bekliyor.

## Depora-Dev uygulama yedeği | 29 Aralık 2026

Kaynakta yalnız okuma yapıldı. supabase/tests/export_application.sql tek sorguda uygulama tablolarını, kullanıcı kimliklerini ve sürüm özetlerini alır. Yetkili, güvenli bir kanaldan yalnız backup alanının UTF-8 JSON değerini tek satır Base64 olarak app içinde node tests/restore-dev.mjs standart girdisine iletir. Base64 gizlilik sağlamaz. Çıktıyı Git, komut geçmişi ve test günlüklerine koymayın.

İlk yerel oturumda Windows giriş akışını engelledi. İzinli çalıştırmada sürüm içerikleri kontrol edildi, veriler geçici PGlite örneğine alındı ve bellek yedeği ikinci bağımsız örneğe geri yüklendi. 22 tablo ve tüm satır değerleri eşleşti. Firma, şube, depo ve üyelik birer satırdı. İki kullanıcı kimliği ve ilişkisiz bir kimlik için firma, şube ve depo görünürlüğü doğrulandı. Kaynakta işlem verisi bulunmadığından sipariş ve sevkiyat kanıtı ayrı yapay veri testine aittir.

Prova kalıcı yedek oluşturmaz. Supabase Auth hizmetinin parolaları ve oturumları kapsam dışıdır. Storage boştu. İşletme verisi almadan önce kalıcı yedek politikası, erişim sorumlusu, hedef kurtarma süresi ve kabul edilebilir veri kaybı belirlenmeli. Yönetilen hizmetin ayrı hedefe tam kurtarılması ve gerçek giriş kontrolü açık.
