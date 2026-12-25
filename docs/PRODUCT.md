# Ürün, hedef kitle ve saha doğrulaması

## Ürün ve başarı ölçüsü

**Onaylı hedef** Mobilya ve yan sanayide çalışan 10–50 kişilik imalathaneler. İlk görüşmeler için İnegöl öneriliyor. Eğitim ve ticarileştirme birlikte yürütülecek. Nihai amaç üretim odaklı bir ERP. Ön muhasebe ileride ayrı bir ürün veya entegrasyon olarak değerlendirilebilir.

İşletme sahibi bir sipariş açınca şu dört soruyu cevaplayabilmeli.

1. Hazır ürünlerden kaçını gönderebilirim, kaçını üretmem gerekir?
2. Üretimi ne engelliyor, kim ne zaman harekete geçmeli?
3. Hangi ürünler hangi aşamada ve ne kadarı gerçekten teslim edildi?
4. Tahmini maliyetim ile kayıtlı gerçekleşen maliyetim arasındaki fark ne?

### Pilot için önerilen sınır

İlk örnek işletmede standart ölçülerle sipariş üzerine masa üreten tek bir atölyenin sürecini prova et. Koltuk ve özel ölçü işlerini model tasarımında düşün. İlk denemeye zorunlu kılma. Pilotun gerçek sektörünü görüşmeyle kesinleştir.

| Kontrol | Önerilen kabul ölçüsü | Ölçüm |
|---|---|---|
| Stok doğruluğu | Aynı malzeme iki kez ayrılamaz | İki oturumla eş zamanlı sipariş |
| İzlenebilirlik | Bir stok farkının kaynağı bulunur | Hareketten ilgili belgeye git |
| Kullanım | İşçi atanan işi yardımsız bildirir | Gözlemle, süre ve hata kaydet |
| Yönetici ekranı | En riskli işi ve nedenini 30 saniyede bulur | Önceden hazırlanan gecikme senaryosu |
| Teslimat | Her sefer ve eksik koli ayrı izlenir | TESTS.md içindeki çift sevkiyat testi |
| Veri ayrımı | Firma A, firma B'nin hiçbir özel kaydını göremez | Arayüz ve veri erişim testleri |
| Ticari doğrulama | Pilot işletme bir sonraki gerçek denemeye zaman ayırır | Sözlü beğeni ile pilot taahhüdünü ayrı kaydet |

## Saha araştırması şimdi başlamalı

Sprint 8'e kadar bekleme. İlk hedef iki veya üç uygun işletmede sahip, depo sorumlusu ve üretim çalışanından mümkün olduğunca farklı bakış açıları almak. Bu sayı ticari geçerlilik kanıtı değildir.

| Sorulacak soru | İstenen kanıt | Hangi kararı etkiler? |
|---|---|---|
| Son geciken siparişi anlatır mısınız? | Gecikmenin ilk fark edildiği an | Ana ekran uyarıları |
| Yeni sipariş gelince önce kime soruyorsunuz? | Gerçek karar sırası | Onay yetkisi |
| Aynı malzemeyi iki işe ayırdığınız oldu mu? | Son örnek ve telafisi | Rezervasyon önceliği |
| Levhayı hangi birimde alıp hangi birimde tüketiyorsunuz? | Ölçü ve fire örneği | Reçete dönüşümleri |
| Depodan çıkıp kullanılmayan malzemeye ne oluyor? | İade ve sayım örneği | Tüketim modeli |
| Fason işlem var mı? | Ürünün işletmeden çıkıp döndüğü adım | Dış operasyon ihtiyacı |
| Bir takım kaç koli, eksik koli nasıl fark ediliyor? | Örnek etiket veya liste | Paket takibi |
| İşçiler iş bitimini nasıl bildiriyor? | Telefon, tablet, kâğıt, ustabaşı | PWA ve ortak cihaz |
| Bugün hangi bilgileri iki kez giriyorsunuz? | Excel ve mevcut yazılım arasındaki geçiş | Aktarım ve entegrasyon |
| Son hatanın zaman veya para maliyeti neydi? | Yaklaşık kayıp ve sıklık | Ticari değer |
| Bu demoyu kendi seçtiğiniz siparişle denemek ister misiniz? | Tarihi belli küçük pilot | Satın alma niyeti |

Önce mevcut süreci dinle, sonra demoyu göster. İzinli, kimliksizleştirilmiş örnekler iste. Müşteri listesi veya fiyat dosyasını gereksiz yere kopyalama. Görüşme kaydında işletme kodu, tarih, rol, gözlenen olay, mevcut çözüm, sıklık, etki, açık soru ve önerilen değişiklik bulunsun.

## Referanslar ve kararların sınırı

Önceki UR-GE araştırmasında başvurulan sayfalar aşağıdadır. Üreticinin anlattığı yetenekler rakip referansıdır. Her özellik canlı ortamda denenmedi. Bu kaynaklar pilot işletmenin talebini tek başına kanıtlamaz.

- [Üretimden sevkiyata iş akışı](https://urgeerp.com/siparisten-faturaya-is-akisi.html)
- [Uygulama ekranları](https://urgeerp.com/ekran-goruntuleri.html)
- [Malzeme ihtiyaçları](https://urgeerp.com/malzeme-ihtiyaclari.html)
- [Paket ve koli yönetimi](https://urgeerp.com/paket-yonetimi.html)
- [Ürün rotaları](https://urgeerp.com/proses-rotalari.html)
- [Veri aktarımı](https://urgeerp.com/veri-aktarimi.html)
- [Eğitim örnekleri](https://urgeerp.com/egitim-videolari.html)

Bir rakipte bulunan özelliği eklemeden önce hangi gözlenen sorunu çözdüğünü, hangi kullanıcıya yarayacağını, başarı ölçüsünü ve ertelenirse oluşacak kaybı yaz. Somut cevap yoksa sonraya bırak.

[Belge dizini](../README.md)
