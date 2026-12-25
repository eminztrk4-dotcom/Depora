# Siparişten teslimata iş kuralları

## Ana veriler

- Tek şubeli firmaya otomatik Merkez şube oluştur. Aynı şubeye birden fazla depo bağlanabilir. Üretim alanını ayrı bir stok konumu olarak izlemek önerilir.
- Müşteri tipi, unvan veya ad, telefon, yetkili, e-posta, adresler, vergi bilgileri ve not alanları. Kod otomatik. Müşterinin adresi sonradan değişse de önceki sevkiyatın adresi değişmez.
- Tedarikçi kartı ile malzeme ilişkisi çoktan çoğa. Son alış tarihi, birim fiyat, para birimi, ölçü birimi ve teslim süresini birlikte göster. Farklı para birimleri veya paket miktarlarını doğrudan kıyaslama. Son fiyatı güncel teklif gibi gösterme.
- Ürün tipleri hammadde, yarı mamul ve mamul. Takım bir satış bileşimi olabilir. Stoklu takım ile bileşenlerden oluşturulan takımın aynı anda iki kez stoktan düşmesini engelle.
- Ürün kodu, ad, kategori, birim, fotoğraf, varsayılan fiyatlar ve minimum stok. Gerçek stok anahtarı varyant ve konumdur. Seçeneksiz ürüne de tek bir varsayılan varyant tanımlanabilir.
- Renk, ölçü, kumaş, ayak ve kaplama değişikliği yeni bir stok veya reçete gerektiriyorsa ayrı varyant kullan. Serbest nottan otomatik tüketim hesabı üretme.
- Adet tam sayı. Kilogram, metre ve alan kesirli olabilir. Ölçü dönüşümünde boyutları doğrula. Bir levhanın alanı bilinmeden levhayı metrekareye çevirme. Toplam alan, parçaların levhaya sığacağını kanıtlamaz.

## Sipariş ve rezervasyon

1. Taslak sipariş müşteri, teslimat adresi, satırlar, fiyat, miktar, tarih ve gerekirse özel talep içerir. Taslakta stok önizlemesi yap, kesin rezervasyon yapma.
2. Onayda ilgili kayıtların son halini aynı veritabanı işlemi içinde tekrar kontrol et. Önce uygun hazır mamulü ayır. Kalan miktar için üretim gereksinimi hesapla.
3. Çok seviyeli reçeteyi açarken mevcut kullanılabilir yarı mamulü önce ayır. Sadece üretilecek yarı mamul miktarı için alt reçeteyi aç. Döngüyü reddet. Aynı bileşenin farklı dallardaki ihtiyacını topla.
4. Serbest stok = uygun fiziksel stok − açık rezervasyonlar. Karantina, hasarlı ürün ve yoldaki tedarik bu stoğa girmez. Negatif serbest stok hata olarak ele alınır.
5. Mevcut malzemeler kısmen ayrılabilir. Eksik malzeme siparişi durdurmaz. Üretime alınan miktarın fiilen gereken girdileri bulunmalıdır. Bir malzemenin rezervasyonunu başka siparişe sessizce aktarma.
6. Üretim ihtiyacı = sipariş adedi − hazır mamulden ayrılan miktar. Bu ilk onay formülüdür. Yeniden planlamada devam eden iş ve önceden karşılanan miktarı ikinci kez planlama.
7. Malzeme bazında yeni alım = en az sıfır olacak şekilde kalan ihtiyaç − bu ihtiyaç için ayrılan stok − tahsis edilebilir serbest stok − zamanında ulaşması beklenen ve bu işe tahsisli açık alım. Aynı tedarik satırını iki işe birden düşme. Gecikecek alımı ayrıca göster.
8. Sipariş, reçete ve rota sürümlerini onay anında sabitle. Değişiklikte eski hareketi silme. Revizyon, fark hesabı, yetkili onayı ve yeni rezervasyon kaydı tut.
9. İptalde tüketilmemiş rezervasyonu serbest bırak. Kullanılmış, üretilmiş veya sevk edilmiş miktarları otomatik olarak geri ekleme. Gerekiyorsa iade, yeniden işleme veya düzeltme belgesi oluştur.

## Reçete, rota ve üretim

- Reçete hangi malzemeden ne kadar gerektiğini, rota hangi sırayla hangi işin yapılacağını açıklar. İkisini ayrı sürümle.
- Standart masa örneği kesim → bantlama → montaj → paketleme. Koltuk örneği iskelet → sünger → döşeme → paketleme.
- İlk pilot için doğrusal sıra yeterli olabilir. Paralel üretimde montaj, aynı ürün için uygun tabla ve ayak takımı miktarı kadar başlayabilir. Birbirinden bağımsız üretimleri zorla sıraya koyma.
- İş emrinde atanan çalışan veya ekip, hedef miktar, tamamlanan sağlam adet, hata, tahmini süre, gerçek süre, öncelik ve teknik dosya bulunur.
- Başlat, duraklat, devam et, kısmi bildir ve tamamla olaylarını sakla. Duraklama süresini çalışma süresinden çıkar. Aynı kişinin çakışan zaman kayıtlarını kontrol et.
- İlk aşamada 8 sağlam parça tamamlandıysa ikinci aşama en fazla o 8 parçayı kullanabilir. Bir sonraki aşama birden fazla parça gerektiriyorsa oranları dikkate al. Fire ve yeniden işlenecek ürün kullanılabilir miktarı artırmaz.
- Onaylı kural üretim başlangıcında stok düşümüdür. Önerilen uygulama, başlatılan parti kadar malzemeyi hammadde deposundan üretim alanına çıkarmak ve rezervasyonu aynı anda azaltmaktır. Daha sonra tüketim, fire ve kullanılmayan iade ayrı kaydedilir. Aynı malzemeyi iki kez düşme.
- İşletme fiziksel çıkışı operasyon bazında yapıyorsa parti yerine o operasyonun malzemesini çıkar. Bu tercihi pilotta doğrula.
- Sağlam son ürün depo kabulüyle mamul stoklarına girer. Otomatik kabul açıksa aynı üretim bildirimi ikinci bir stok girişi yaratmamalı. Siparişe üretilen ürünün başka siparişe ayrılmasını önle.
- Kesim listesinde parça adı, en, boy, kalınlık, miktar, malzeme, bantlanacak kenar ve bağlı iş emri bulunsun. Otomatik yerleşim ve CNC dosyaları sonraya kalır.

## Tedarik, depo ve sevkiyat

- Önerilen tedarik akışı eksik bul → tedarikçi karşılaştır → satın alma kaydı oluştur → beklenen tarihi gir → kısmen veya tamamen teslim al → kabul edilen miktarı stoğa ekle → eksik hesabını yenile. Tedarikçiye otomatik mesaj gönderme.
- Transferi kaynak çıkışı ve hedef girişi olarak bağla. Şubeler arası taşıma sürdüğünde yoldaki miktarı iki depoda birden gösterme. Sayım farkı için gerekçe ve yetkili kaydı zorunlu olsun.
- Her sevkiyatın ayrı numarası, satırları, araç bilgisi, yükleme zamanı ve teslim olayları bulunur. Aynı sipariş satırı birden çok sevkiyata bölünebilir.
- Paket tanımı örneği 1/3 tabla, 2/3 ayaklar, 3/3 bağlantı elemanları. Birden fazla masa için paketleri doğru ürüne bağlayacak benzersiz grup numarası kullan. Etiket basımı veya yeniden basımı ikinci paket kaydı yaratmaz.
- Bir masanın üç kolisinden ikisi yüklendiyse eksik adı ve sıra numarası gösterilsin. Eksik ürünü tam teslim sayma. Koli kontrolü yalnız çok parçalı ürünlerde zorunlu yapılabilir.
- Mamul stoğu fiziksel çıkışta azalır. Teslim onayında tekrar düşmez. Teslim edilen miktar ilgili sevkiyatın çıkışını aşamaz. Tüm geçerli kalemler teslim edildiğinde sipariş kapanır.
- Hasarlı teslim, reddedilen ürün, eksik teslim veya iade gerekçe ve miktar ile izlenir. Kontrol edilmeden satılabilir stoğa ekleme.

## Maliyet ve raporlama

| Bileşen | Tahmini | Gerçekleşen |
|---|---|---|
| Malzeme | Reçete miktarı × plan fiyatı | Kayıtlı tüketim × o anda geçerli maliyet |
| İşçilik | Planlanan saat × ücret oranı | Duraklama hariç kişi-saat × kayıtlı oran |
| Fire | Reçetedeki tahmini oran | Tüketim toplamına dahil değilse ayrıca ekle |
| Ambalaj ve genel gider | Tahmini tutar veya seçilen dağıtım | Siparişe verilen gerçek pay |

Örnek maliyet ondalık hesapla doğrulanır. Bir masa için 850 TL panel, 480 TL ayak, 32 TL vida, 40 TL bant ve 20 TL tutkal toplamı 1.422 TL. Buna 250 TL işçilik, 50 TL ambalaj, 30 TL ek fire ve 100 TL genel gider eklenirse 1.852 TL olur. 2.500 TL karşılaştırılabilir satış fiyatında fark 648 TL, satışa oranı %25,92. Bu örnek, yalnız panel, ayak ve vida kullanan basitleştirilmiş stok testinden ayrıdır.

Vergi, iskonto ve para birimini tutarlı karşılaştır. Sıfır satışta marj gösterme. Ücret veya gider eksikse ekranda eksik maliyet uyarısı ver. Hesaplanan katkıyı net şirket kârı olarak sunma. Maliyet değerleme yöntemi ve gider dağıtımını pilotla doğrula. Finans ve ücret alanlarını yetkisiz istemciye hiç gönderme.

## Uyarı ve yönetim

Gecikme, malzeme açığı, kritik stok, yeni görev, iş durması, tamamlanan üretim ve teslimat için uygulama içi uyarı planlıdır. Her bildirimin ilgili kaydı, hedef rolü ve çözüldü durumu olsun. Açık sorun için her yenilemede yeni bildirim yaratma. WhatsApp, SMS, e-posta sonraya bırakılır.

[Sayısal doğrulama örnekleri](TESTS.md) · [Veri modeli](DATABASE.md)

[Belge dizini](../README.md)
