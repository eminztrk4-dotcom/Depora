# Geliştirme sırası ve kapsam

## Vibe coding süreci ve kontrol noktaları

| Sıra | Aşama | Bugünkü durum | Çıkış koşulu |
|---|---|---|---|
| 1 | Problem ve hedef kitle | Tanımlandı | Varsayımları yaz |
| 2 | Rakip ve süreç incelemesi | İlk tur tamamlandı | Gözlem ile ürün iddiasını ayır |
| 3 | Saha doğrulaması | Açık | Gerçek siparişi baştan sona gözlemle |
| 4 | Kapsam ve ekranlar | İlk taslak var | Pilot için gerekli akışları ayır |
| 5 | Tıklanabilir prototip | V2 var | Kullanıcı görev denemesi ve hata listesi |
| 6 | Teknik hazırlık | Başlangıçta bekliyor | Git, çalıştırma, yerel veri ve test ortamı |
| 7 | İlk çalışan uçtan uca özellik | Bekliyor | Giriş → kayıt → rezervasyon → yenileme |
| 8 | Aşamalı geliştirme | Bekliyor | Her değişiklikte test ve kullanıcı demosu |
| 9 | Pilot | Bekliyor | Gerçek süreçle paralel karşılaştırma |
| 10 | Yayın ve bakım | Bekliyor | Geri yükleme provası, erişim denetimi, hata izleme |

### Her geliştirme turu

Gereksinimi oku → mevcut dosyayı ve testleri incele → küçük kabul örneği yaz → değişikliği uygula → olumlu ve olumsuz örnekleri çalıştır → ekranı kontrol et → farkı gözden geçir → karar ve ilerleme kaydını güncelle. Bir bağımlılık engel olursa sahte başarı gösterme. Örneğin veritabanı çevrimdışıysa saf hesap testlerini tamamla ve canlı bağlantı testini açık bırak.

## Geliştirme planı ve kapsam kontrolü

Sprint burada teslim edilebilir iş grubu anlamına gelir. Her sprintin bir hafta süreceği varsayılmıyor. Emin'in günlük 2–3 saatlik çalışma aralığına göre her oturumda yalnız bir küçük sonuç hedefle. İki sprintlik gerçek çalışma süresini ölçmeden takvim sözü verme.

**Uygulama sırası** Önce 1 ve 2 ile temeli kur. Ardından 4–8'in yalnızca tek müşteri, tek malzeme ve iki sipariş için gereken küçük kısmını öne al. Bu ilk denemede gerçek veritabanına yaz, tarayıcıyı yenile, ikinci kullanıcıyla sonucu doğrula. Sonra 3–8'in kalan ekran ve kurallarını tamamla. Bu biçimde ikinci bir stok altyapısı kurmadan en önemli varsayımı erken test etmiş olursun.

| Sprint | İş paketi | Tamamlanma kanıtı |
|---|---|---|
| 01 | Yerel proje, Git, paket yönetimi, test altyapısı | Temiz kurulum talimatları, çalışan açılış ekranı, başarılı derleme ve ilk otomatik test |
| 02 | Firma, merkez şube, depo, giriş ve üyelik | İki örnek işletme arasında erişim engelli. Yetkili kendi kayıtlarını görebiliyor |
| 03 | Arayüz iskeleti, gezinme ve ortak bileşenler | Rol bazlı menü, form hatası, boş ve yükleniyor durumları masaüstü ve mobilde çalışıyor |
| 04 | Müşteri, tedarikçi ve toplu aktarım | Hatalı dosya önce önizlemede belirtiliyor. Aynı satır tekrar işlendiğinde çift kayıt yok |
| 05 | Ürün, varyant, ölçü birimi ve takım | Aynı modelin iki renginin stoğu karışmıyor. Takımın parça miktarları doğrulanıyor |
| 06 | Reçete, rota, yarı mamul ve kesim listesi | Sürüm sabitleme ve döngü reddi çalışıyor. Hazır yarı mamulün girdileri tekrar istenmiyor |
| 07 | Stok hareketi, sayım, transfer, rezervasyon | Çift istek ve eş zamanlı işlem testleri geçiyor. Hareket toplamı mevcut miktarla aynı |
| 08 | Sipariş, kısmi planlama, malzeme hesabı | Satıştan üretim ihtiyacına kadar gerçek veri ile demo. Hazır ürün ve yoldaki alımlar doğru ayrılıyor |
| 09 | Tedarik, satın alma, kısmi mal kabul | 10 birim siparişin 6'sı kabul edildiğinde 4'ü bekliyor. Fiziksel stok 6 artıyor |
| 10 | Üretim planı, parti, iş emirleri | 20 ürünün 16'sı başlatılabiliyor. 8 sağlam parça sonraki işe aktarılabiliyor |
| 11 | İşçi ekranı, süre, sorun, fire | Atanan çalışan kendi işini bildiriyor. Duraklama süresi ve hatalı parçalar doğru ayrılıyor |
| 12 | Koli, paket grubu, sevkiyat, teslimat | 12 ve 4 adetlik iki bağımsız sevkiyat test ediliyor. Eksik koli görünür ve kayıtlı |
| 13 | Planlanan ve gerçekleşen maliyet | Örnek hesap tutuyor. Sonradan değişen fiyat geçmiş raporu değiştirmiyor |
| 14 | Dashboard, bildirim ve raporlar | Özet sayıdan ilgili filtreli listeye geçiliyor. Yetkisiz kullanıcıda maliyet görünmüyor |
| 15 | Pilot, geri yükleme ve kullanım kontrolü | Veri mutabakatı, kullanıcı görevleri, erişim ve geri dönüş provası kayıt altına alınmış |

### Teslim noktaları

- **Bugün** V2 ile saha görüşmesi yapılabilir. Bu aşamada örnek rakamlar gösterilir, müşterinin üretim verisi girilmez.
- **İlk teknik kanıt** İki sipariş aynı stoğu paylaşıyor. Yeniden açıldığında kayıtlar duruyor. İkinci işletme göremiyor. Gerekli en küçük tablolar dışında yeni modül açma.
- **Sprint 8** Gerçek kayıtlarla çalışan satış ve stok demosunu pilot adayıyla değerlendir. Pilot adayından alınan görüşe göre kalan eklerin önceliğini düzenle.
- **Sprint 12** Siparişten ayrı teslimatlara kadar uçtan uca prova. Henüz muhasebe entegrasyonu veya eksiksiz finans raporu sözü verme.
- **Sprint 15** Önce mevcut işleyişle paralel bir pilot. Veri kaybı, işletmeler arası sızıntı veya çift stok hareketi görülürse canlı kullanıma geçme. Kaynağı düzeltip testi tekrarla.

### Sonraya bırakılanlar

Teklifin PDF ile müşteriye sunulması ve siparişe dönüşmesi, farklı bayi fiyatları, barkod okuyucu, kapsamlı iadeler, tam kapasite planlama ve Gantt, otomatik levha yerleşimi, CNC, personel bordrosu, makine bakımı, rota optimizasyonu, canlı araç konumu, 3B yükleme ve yapay zekâ ile görsel üretim. Ön muhasebe, e-belge ve finans entegrasyonları ayrı iş paketleridir. Bunlar için boş ekranlar ve çalışmayan düğmeler üretme.

## İlk Codex oturumu

Aşağıdaki komutu proje klasöründe yeni oturuma ver. Bu rehberin hazırlanmasıyla geliştirme otomatik başlamış sayılmaz.

```text
AGENTS.md ve docs/PROGRESS.md dosyalarını oku. docs/ROADMAP.md içindeki Sprint 01 ve docs/TESTS.md içindeki ST-01 ile başla.
Önce mevcut dosyaları ve Git durumunu kontrol et. İki HTML prototipini koru.
Sprint 01'i uygula. Yeni Depora için app altında React + TypeScript tabanını,
test çalıştırıcısını, örnek ortam dosyasını ve Türkçe çalıştırma talimatlarını hazırla.
Mevcut bir Git deposu varsa onu kullan. Yoksa proje kökünde yalnız yerel Git başlat.
Bağımlılık klasörlerini, derleme çıktılarını ve sırları izleme dışında bırak.
Uzak depo oluşturma, yayın yapma, eski Supabase veya n8n sistemine bağlanma.
Önce ST-01 için saf rezervasyon hesabını ve birim testini yaz.
Bu testin veritabanında gerçek eş zamanlılığı kanıtlamadığını belirt.
Yerel veritabanı araçlarını denetle. Eksikler varsa bağımsız işleri tamamla.
Derleme, tür kontrolü, test ve varsa lint çalıştır. Gerçek sonuçları yaz.
docs/PROGRESS.md dosyasını güncelle. Sonraki iş için Sprint 02'nin giriş koşullarını belirt.
Aşama geçişlerinde kısa bilgi ver. Yalnız kritik ve geri alınamaz kararlarda sor.
```

### İlk teknik kanıtı tamamlarken

- Sprint 01'deki saf hesap yalnız verilen sayılardan ayrılacak miktarı ve açığı döndürür. Aynı anda iki tarayıcı kullanıldığında tek doğruluk kaynağı veritabanıdır.
- Sprint 02'de yalnız yeni, yalıtılmış geliştirme ortamı kullan. Eski projeye bağlanma. Gerekirse yerel geliştirme ve yeni uzak deneme projesi seçeneklerini maliyet, erişim ve kurulum gereksinimiyle karşılaştır.
- Kimlik ve firma ayrımı hazır olunca en küçük örnek için varyant, depo, hareket, sipariş satırı ve rezervasyonu bağla. İki bağımsız bağlantıdan gerçek ST-01 testini çalıştır. Test sonucunda 10 fiziksel, 10 ayrılmış, 0 serbest ve toplam 6 açık beklenir.
- Demo verisi üretmek için tekrarlanabilir bir geliştirme komutu kullan. Gerçek kullanıcı parolalarını dosyaya yazma.

### Sonraki oturum komutu

```text
AGENTS.md ve docs/PROGRESS.md dosyalarını oku. Mevcut Git farkını incele.
Önce son oturumun kaldığı durumu doğrula. Sıradaki test edilebilir tek işi seç.
İlgili kabul testini göster, değişikliği uygula ve gerçek test sonuçlarını kaydet.
Başarılı, eksik ve engellenen işleri ayır. Önceki kullanıcı değişikliklerini koru.
```

[Güncel durum](PROGRESS.md) · [Kabul ölçütleri](TESTS.md)

[Belge dizini](../README.md)
