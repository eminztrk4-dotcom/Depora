# Güncel durum ve devir notları

## 2 Ocak 2027 — Depo bazlı görüntüleme
- eac2cbb tedarikçi geçmişi GitHub doğrulandı. Depora-Dev 20270102003901 ile eşleşti. İşletme sahibi aktif işçiye belirli depoların miktarlarını görüntüleme izni verebilir ve kaldırabilir. Başlangıçta izin yok. Fiyat, sayım yazma, transfer ve kabul yetkisi verilmez.
- 48 yerel test, SQL, kurtarma, tür, lint, derleme ve Edge dört genişlik geçti. Uzak geri alınan SQL yetki ve transfer kontrolleri geçti. Büyük girdi otomatik inceleme sınırına takılınca QA-RACE verisi hariç uygulama yedeği ayrı bellekte doğrulandı. 15 sürüm, 23 tablo, 2 kimlik ve 4 satır. Tam hizmet kurtarması ve işletme pilotu açık.

## 2 Ocak 2027 — Malzeme bazında tedarikçi seçimi
- 970d8c0 sipariş değişiklikleri GitHub doğrulandı. Aktif tedarikçiler geçmiş malzeme alımlarına göre gruplandı. Termin medyanı beklenen tarihlerden hesaplanır, fiili süre değildir. Demo revizyon tekrarı alan sırasından bağımsız ve bırakma gerekçesi kayıtlı.
- Yerel kontroller ve Edge dört genişlikte geçmişi olan ve olmayan malzeme seçimi geçti. Sırada depo bazlı salt okuma yetkisi.

## 2 Ocak 2027 — Sipariş iptali ve revizyon
- 56c0ee5 tahsis yarışının uzak Git kaydı. İşlem görmemiş siparişler gerekçeyle iptal veya revize edilir. Rezervasyonlar serbest kalır. Revizyon güncel reçete ve rotayla yeni bağlı sipariş açar. Arşiv geçmişte görünür, aktif işlerden ayrıdır. Alım, parti, sevkiyat veya maliyet kaydında değişiklik engellenir.
- Depora-Dev 20270102003424 içerik eşleşti, geri alınan SQL geçti. Yerelde 48 test, SQL, kurtarma, tür, lint, derleme ve 4 Edge genişliği geçti. Yeni akışın gerçek kullanıcı yarışı sınanmadı. QA-RACE temizliği açık. Sırada tedarikçi seçimi ve depo yetki sınırları.

## Sprint 15 — İki oturumlu tahsis
- Depora-Dev üzerinde iki geçici sahip iki 8 birimlik sipariş için sonradan gelen 10 birimi eşzamanlı istedi. İlk 8 geçti, ikinci 8 reddedildi, kalan 2 geçti. Tekrar hareket eklemedi. İki oturumda 10 fiziksel, 10 ayrılan, 0 serbest, 6 açık.
- Temizlik bağlantı onayı zaman aşımına uğradı. Bu testin QA-RACE- önekli firması, 2 hesap, 2 oturum ve 25 bağlı kayıt kaldı. Temizlik sonrası sıfır sayımı gerekli. Sırada sipariş değişiklikleri.

## 1 Ocak 2027 — Sprint 15 bütünleşik akış incelemesi
- 01–06 katkısıyla serbest malzemeyi siparişe ayırma, yönetim uyarıları ve maliyet geçmişinde sayfalama düzeltildi. Depora-Dev 20270101210856 eşleşti.
- 47 test, tür, lint, derleme, yerel SQL ve kurtarma geçti. Edge demo dört genişlikte tahsis ve filtreleri geçti. Uzak SQL iki senaryo ve 13 sürümlü uygulama yedeği geçti.
- Sırada yeni tahsis için iki oturum yarış testi, saha mutabakatı, K08 ve tam hizmet kurtarma var. PILOT.md ve PILOT_GORUSME.md güncel.

## 29 Aralık 2026 — Sprint 15 uygulama yedeği doğrulandı
- Depora-Dev tek sorgu ile okundu. Ayrı bellekte geri yükleme ve erişim testi geçti. 12 sürüm, 22 tablo, 4 uygulama satırı ve 2 kullanıcı kimliği eşleşti. Tüm public tablolarında RLS açık, anonim rolün doğrudan tablo izni yok. 45 test, yerel SQL ve yapay işlem verisiyle kurtarma geçti.
- Tam Supabase hizmet yedeği ve kalıcı yedek saklama doğrulanmadı. Gerçek pilotta işlem mutabakatı, K08 ve yetkili kurtarma hedefi açık. Ayrıntılar docs/PILOT.md içinde.

## 29 Aralık 2026 — Sprint 15 Depora-Dev provası
- Sprint 11–13 kuruldu. 12 sürümün içerikleri eşleşti. Uzak SQL ve gerçek erişim kontrolleri, yerel veritabanı ve geri yükleme testi geçti. Geçici kayıtlar temizlendi.
- Sırada pilot işletme ile paralel çalışma, K08 ve ayrı izinli uzak geri yükleme provası. Saha doğrulaması açık.

## 29 Aralık 2026 — Sprint 15 pilot hazırlığı
- Sprint 14 GitHub d96f820. npm run test:restore iki geçici yerel veritabanında tam tablo karşılaştırması ve yetki tekrarıyla geçti. docs/PILOT.md saha görevleri hazır.
- Sprint 15 açık. Depora-Dev Sprint 10 seviyesinde. Sıradaki işlem izin kapsamında 11–13 sürümlerini sırayla uzlaştırıp gerçek oturumlarda sınamak. Ardından paralel pilot, K08 ve izinli uzak geri yükleme provası. Canlı onayı yok.

## 29 Aralık 2026 — Sprint 14 yerel yönetim özeti
- Sprint 13 GitHub 6897cb1. Firma sahibinde sekiz filtre, kayda bağlı anlık uyarılar ve liste geçişi. Açık sorunlar yenilemede tekrar üretilmez, çözülenler açık listeden düşer. Ayrı bildirim arşivi yok. Sabit örnekler yalnız demo seçeneğinde.
- 45 test, yerel SQL, tür, lint ve derleme geçti. İlk tarayıcı denemesi düzenlenmeden önceki ürün adını bekledi. Güncel adla 320/360/768/1366 geçti. Uzak 11–13 bekliyor. Sırada Sprint 15 yerel geri yükleme ve pilot hazırlığı.

## 29 Aralık 2026 — Sprint 13 yerel maliyet
- Sprint 12 GitHub 85b785b. Sipariş satırına bağlı plan ve gerçekleşen maliyetler belge üzerinden elle giriliyor. Örnek 1.852 TL, katkı 648 TL ve %25,92. 45 test, yerel PostgreSQL, tür, lint, derleme ve dört Edge genişliği geçti.
- K08 değerleme ve gider dağıtımı pilotta netleşmeden otomatik maliyet üretilmiyor. Sprint 11–13 uzak geçişleri bekliyor. Sırada kayıtlı verilerden yönetim özeti.

## 29 Aralık 2026 — Sprint 12 yerel sevkiyat
- Sprint 11 GitHub 1a90201. Üretimden kabul, satıra bağlı koli ve sefer, sevkte stok çıkışı, teslim ve iade eklendi. 43 test, yerel PostgreSQL, tür, lint, derleme ve dört genişlikte Edge geçti.
- 11 ve 12 uzak kurulum ve gerçek oturum doğrulaması bekliyor. Sırada Sprint 13 maliyet. K08 pilot kararı açık.

## 29 Aralık 2026 — Sprint 11 yerel işçi akışı
- Sprint 10 uzak Git kaydı af74830. Aktif sahibin görev ataması ve işçinin kendi görevinde süre, sorun, sağlam, fire ve yeniden işleme bildirimi eklendi. SQL işlev sınırı ve TypeScript tür hataları düzeltildi. Yerel PostgreSQL, tür, lint, derleme ve Edge demo dört genişlik geçti. UR-04 8 parçadan 6 sağlam, 1 fire, 1 yeniden işleme. UR-05 denetimli saatle 120 dakikadan 30 dakika düşüldü. YT-02 yerel SQL başka görev ve yetkisiz erişim kontrolleri geçti.
- Depora-Dev Sprint 10 seviyesinde. Sprint 11 uzak geçişi ve gerçek işçi oturumu ayrıca onay gerektiriyor. Sıradaki bağımsız adım Sprint 12 paket ve sevkiyat akışı.

## 27 Aralık 2026 — Sprint 10 üretim planı ve iş emirleri
- Sprint 09 uzak Git kaydı 1742c96. Sprint 10 Depora-Dev sürümü 20261227215436 ile eşleşti. İlk adım partiyle başlar, üretime çıkan miktar ve rezervasyon birlikte azalır. Sonraki iş yalnız önceki sağlam adedi alır.
- Depora-Dev gerçek iki oturum 20 ürün için 16 birimlik iki eşzamanlı başlangıçtan yalnız birini kabul etti. Kalan 4, panel fiziksel 0 ayrılan 0. 8 sağlam sonrası 9 reddedildi, 8 geçti. Tekrar ve firma ayrımı başarılı. Geçici veriler temizlendi.
- Yerel ve uzak SQL, 41 uygulama testi, Edge dört genişlik, tür, lint, derleme geçti. Vite lucide-react uyarısı sürüyor. Kapsam doğrusal bire bir rota ve işletme sahibi bildirimi. Sırada Sprint 11 atama, işçi bildirimi, süre ve fire. Gerçek atama erişimi için ayrı onay gerekli.

## 27 Aralık 2026 — Sprint 09 satın alma ve kısmi kabul
- 02 SQL, 03 satın alma ekranı, 04 bağımsız SQL testleri, 00 stok ve sipariş bağlantısı. Depora-Dev 20261227214652_purchasing.sql ile eşleşti. Yarı mamul üretim açığı alt girdilerle birlikte satın alma açığı sayılmıyor.
- İki bağımsız kullanıcı aynı 10 birimlik bağlı alıma eşzamanlı 6 istedi. Bir kabul geçti, tekrar tek kaldı. Fiziksel 6, ayrılan 6, serbest 0, üretilebilir 6, beklenen 4. Diğer firma okuyamadı ve kabul yapamadı. Test verileri temizlendi.
- 40 uygulama testi, yerel ve uzak SQL, tür, lint, derleme ve Edge 320/360/768/1366 px geçti. Vite lucide-react uyarısı sürdü. Alımlar tek kalem, geçmiş fiyatlar teklif değildir. Pilot görüşmesi açık. Sırada Sprint 10 parti başlangıcı ve iş emirleri, uzak değişiklik için yeni izin gerekir.

## 27 Aralık 2026 — Sprint 09 başlangıcı
- Sprint 07–08 GitHub main 468a29b ile eşleşti. Yarı mamulün üretilecek kısmı satın alma açığından ayrıldı, planlama testleri ve tür kontrolü geçti. Pilot görüşmesi ve farklı şubelerde yolda transfer ayrı kapsamdır.
- Sırada alım ve kısmi kabulün stok günlüğüne bağlanması var. Sprint 09 için uzak izin ayrıca gerekli.

## 27 Aralık 2026 — Sprint 07 ve 08 doğrulaması
- Önceki altı SQL kaydı satır sonları dışında Depora-Dev ile eşleşti. Beş yerel dosyanın adı uzak sürüme uyarlandı. Eski kayıtlar ve tablolar korunarak sales_orders kuruldu, yerel adı 20261227213817 ile eşlendi. Aşağıdaki eski sürüm farkı uyarıları tarihçedir.
- ST-01 iki kullanıcı, iki müşteri, iki ayrı onayla 10 mamul için 8+8 talep, 8+2 ayrılan, 0 serbest, 6 açık. Tekrar aynı kimliği döndürdü. Diğer firma okuyamadı ve onaylayamadı. ST-04 gerçek siparişte 20 masa, 8 hazır, 12 üretim, 10 üretilebilir, 2 panel eksik. Edge 1366 ve yenileme sonrası 360 px üç kaydı gösterdi. İlk kontrol satır sonuna takıldı, metin doğrulaması düzeltildi. Test kayıtları temizlendi ve sıfır doğrulandı.
- 39 uygulama testi, yerel ve uzak SQL, tür, lint ve derleme geçti. Kuruş altı fiyat ve sıfıra yuvarlanan ihtiyaç denetimi eklendi. Pilot görüşmesi yapılmadı. Yoldaki miktar Sprint 09 kaynağına kadar fiziksel stoktan ayrı, hesapta kullanılmıyor. Sırada önceki engelleri kontrol et ve Sprint 09 kısmi kabulü bağla.

## 25 Aralık 2026 — Sürekli geliştirme ve Sprint 08
- Sprint 08 ve sonraki sprintler aynı görevdir. Kabul ölçütleri doğrulanınca ROADMAP sırasıyla ilerle. Kritik kararlarda mevcut izin sınırlarını koru. Ayrıntılar AGENTS.md içinde.
- Son doğrulanmış adım Sprint 08 yerel sipariş ve satır rezervasyonu. Sprint 07 değişiklikleri korunuyor. 02 SQL, 03 sipariş ekranı, 04 SQL testleri, 00 bağlantı, planlama, stil ve tarayıcı doğrulaması.
- Yerel PostgreSQL sıralı 8+8 talep için 10 ayrılan, 6 açık, tekrar ve firma ayrımı geçti. Eski kilit testi iç işleve yönlendirildi. Edge demo testinde panel yerine adet beklentisi düzeltildi. 320/360/768/1366 px geçti. 38 uygulama testi, tür kontrolü, lint ve derleme başarılı. 20 masada 8 hazır, 12 üretim, 4 hazır tabla ve 6 panel ile 10 üretilebilir, 2 panel eksik. Yoldaki alımlar için gerçek veri kaynağı ve pilot görüşmesi yok.
- Sırada yalnız Depora-Dev için Sprint 08 onayı, önceki kurulum sürümlerinin karşılaştırılması, sipariş geçişi, iki oturumlu eşzamanlı onay, yenileme ve firma ayrımı var. Sprint 07 ve 08 henüz GitHub’a gönderilmedi.

## 25 Aralık 2026 — Ekip
- 06 Prompt Mühendisi yerel ekibe eklendi. Aktif geliştirme Sprint 07.

## 25 Aralık 2026 — Sprint 07 stok hareketleri ve eşzamanlı rezervasyon
- Sprint 06 GitHub main kaydı 92b650f doğrulandı. Sprint 07 için 02 olay günlüğü, 03 stok ekranı, 04 SQL testleri, 00 bağlantı, hesap, Edge ve API testleri. Emin'in onayıyla yalnız Depora-Dev üzerinde 20261225130000_stock_events.sql uygulandı. Uzak sürüm 20261225112615. Otomatik geçişten önce sürüm farklarını uzlaştır.
- ST-01 yerel SQL sıralı testten ayrı olarak Depora-Dev üzerinde iki farklı kullanıcı, bağımsız oturumlar ve paralel API çağrılarıyla çalıştı. 10 panel için 8+8 talep, beklenen ve gözlenen 8+2 ayrılan, 0 serbest, 6 açık. İki ayrı kullanıcı kaydı SQL ile doğrulandı.
- ST-02 gerçek API eşzamanlı çift 10 panel girişi tek olay ve aynı kimlik döndürdü. ST-03 geçersiz hedefe 6 panel transfer reddedildi, olay sayısı değişmedi. 6 panel rezervasyon bırakıldıktan sonra başarılı transfer ve hedefte 5 panel sayım sonrası kaynak 4 fiziksel, 4 ayrılan, hedef 5 serbest. Geçici hesap ve test verileri temizlendi, sayılar sıfır.
- 37 uygulama testi, yerel PostgreSQL, uzak stock_events.sql, tür kontrolü, lint ve derleme geçti. Edge demo 320/360/768/1366 px giriş, kısmi ayırma, bırakma, transfer, sayım, çıkış ve rol kontrolü geçti. Fiziksel telefon kullanılmadı.
- İlk kapsam aktif firma sahibi ve anlık transfer. Referans elle girilir. Sipariş bağlantısı, yolda transfer, depo sorumlusu yetkilendirmesi ve üretim önizlemesinin otomatik stok bağlantısı henüz yok.

## 25 Aralık 2026 — Sprint 06 reçete ve rota
- 02 sürüm tablosu ve kayıt işlevi, 03 üretim ekranı, 04 SQL kabul testleri, 00 entegrasyon, çok seviyeli hesap ve Edge testleri. Onayla yalnız Depora-Dev üzerinde 20261225120000_production_versions.sql uygulandı. Uzak sürüm 20261225095520. Otomatik geçişten önce sürüm farklarını uzlaştır.
- 35 uygulama testi, yerel ve uzak SQL, tür kontrolü, lint ve derleme geçti. Vite lucide-react use client uyarısı sürüyor. Edge demo ilk sürüm seçicisi zaman aşımı düzeltildi, 320/360/768/1366 px geçti. Gerçek API testinde iki sürüm 6 ve 12 birim hesapladı, kesim ve rota yeniden okundu. Anonim erişim 401, firma dışı ve doğrudan yazma 403. Geçici kayıtlar temizlendi ve sıfır kaldığı doğrulandı.
- Hazır miktarlar elle giriliyor, stok hareketi yok. İş emri referansı metindir. Gerçek eşzamanlılık ve siparişe bağlama sonraki aşamalarda. Sırada Sprint 07 stok, sayım, transfer ve rezervasyon.

## 25 Aralık 2026 — Sprint 05 ürün düzenleme ve tarayıcı doğrulaması
- 02 katalog ayrıntıları, 03 arayüz, 04 SQL testleri, 00 fotoğraf dönüştürme, kayıt bağlantısı, tarayıcı ve API testleri. Emin'in onayıyla yalnız Depora-Dev üzerinde 20261225110000_catalog_details.sql uygulandı. Uzak sürüm 20261225093950. Otomatik geçiş öncesi sürüm farklarını uzlaştır.
- 33 uygulama testi, yerel PostgreSQL, uzak catalog_details.sql, lint, tür denetimi ve derleme geçti. Vite lucide-react use client uyarısı sürüyor. Edge demo 320/360/768/1366 px geçti. Gerçek telefon kullanılmadı. Gerçek API ayrı test edildi. Fiyat, kategori, fotoğraf, minimum stok, pasif parça, yeniden etkinleştirme, takım geçmişi ve firma ayrımı doğrulandı. Test kayıtları temizlendi.
- Ürün kartında kod, tür, birim ve varyantlar sabit. Minimum stok bir eşiktir, fiziksel stok hareketi oluşturmaz.

## 25 Aralık 2026 — Sprint 05 Depora-Dev doğrulandı
- Emin'in onayıyla yalnız Depora-Dev üzerinde 20261225100000_catalog.sql kuruldu. Uzak sürüm 20261225093044. Otomatik geçiş öncesi catalog ve parties sürümlerini uzlaştır, tekrar uygulama.
- supabase/tests/catalog.sql geçti. İlk API bağlantısında geçici DNS hatası oldu. Tekrarda uygulamanın catalogStore koduyla iki varyant ve takım kaydedilip yeniden okundu. Mükerrer varyant, yabancı firma parçası ve kesirli adet reddedildi. Yetkisiz okumada yabancı kayıt dönmedi. Anonim okuma 401, başka firmaya kayıt ve doğrudan yazma 403. Geçici kayıtlar temizlendi ve sıfır kaldığı doğrulandı.
- Üç tabloda satır güvenliği açık. Test hesabı, üyelik, iki firma ve katalog test kayıtları temizlendi, kalan sayıları sıfır. Bu turda tarayıcı ve fiziksel stok hareketi denenmedi.

## 25 Aralık 2026 — Sprint 05 yerel ürün kataloğu
- 02 katalog şemasını, 03 ürün ekranını, 04 SQL testlerini hazırladı. 00 firma menüsü, demo, Supabase bağlantısı, varyant stok ayrımı ve kayıt testlerini ekledi. İşletme sahibi ürün arayabilir ve birden fazla varyantla takım veya ürün oluşturabilir. Demo yenilemede sıfırlanır.
- 32 uygulama testi, yerel PostgreSQL testleri, tür kontrolü, lint ve derleme geçti. Katalog ayrı yükleniyor. Vite lucide-react için use client uyarısı veriyor.
- Uzak kurulum yapılmadı. Gerçek API, masaüstü ve mobil tarayıcı doğrulaması bekliyor. Düzenleme, pasife alma, kategori, fiyat, fotoğraf ve minimum stok henüz yok. Stok ayrımı hesap testidir. Gerçek depo hareketi yapılmadı.
- Depora-Dev için Sprint 05 onayı alınırsa önceki parties sürüm farkına dikkat et. Yalnız 20261225100000_catalog.sql hedeflenmeli.

## 25 Aralık 2026 — Sprint 04 Depora-Dev doğrulandı
- Emin'in onayıyla yalnız Depora-Dev üzerinde 20261225000100_parties.sql kuruldu. Supabase kayıt sürümü 20261225091836. Sonraki otomatik geçişten önce sürüm farkını uzlaştır, tabloyu yeniden kurma.
- supabase/tests/parties.sql geçti. Gerçek API'de anonim okuma 401, geçici firma sahibi oturumunda iki kart eklendi, aynı CSV yükünün tekrarında sıfır eklendi. Yeniden okumada kendi firmasında iki, diğerinde sıfır kart göründü. Diğer firmaya ekleme 403. Geçici hesap, firmalar, üyelik ve kartlar temizlendi, sayıları sıfır. Tarayıcıdan gerçek CSV dosyası denenmedi.
- Sırada Sprint 05 ürün ve varyantlar.

## 25 Aralık 2026 — Sprint 04 yerel kartlar ve erişim denetimi
- 02 parties şeması, 03 kart ekranı, 04 SQL testleri, 00 Supabase bağlantı kodu ve PGlite testi. Düzenlemede çoğalan form anahtarı düzeltildi. CSV tekrarında veritabanı benzersizlik kuralı ve çakışma atlama kullanılıyor.
- Edge 320/360/768/1366 px demo CSV ve taklit API ile kart ekleme, düzenleme, arama, pasife alma ve yeniden yükleme geçti. Tür hataları düzeltildi. npm run typecheck, npm run lint, npm test, npm run test:db ve npm run build başarılı. Vite lucide-react use client uyarısı verdi.
- Uzak şema provası otomatik onay denetimince reddedildi. Depora-Dev değiştirilmedi. Sıradaki adım açık onay gelirse parties şemasını yalnız Depora-Dev üzerinde kurup gerçek API ve erişim testlerini çalıştırmak. O zamana kadar demo geçicidir.


## 25 Aralık 2026 — Sprint 03 arayüz yenilemesi
- 03 uygulama kabuğu, menü, logo ve mobil düzeni hazırladı. 00 giriş ekranı, örnek sipariş filtreleri, ayrıntılar, haftalık üretim grafiği ve hızlı erişimi ekledi. 04 incelemesiyle geçici kayıt uyarıları ve kart türü düğmeleri güncellendi.
- npm run typecheck, npm run lint, npm test (29 test) ve npm run build geçti. Vite lucide-react içindeki use client yönergesini yok saydı. Edge 320/360/768/1366 px demo, filtre, ayrıntı, dönem değişimi, CSV aktarımı ve rol geçişi geçti. Taklit Auth ile çoklu firma seçimi, boş şube listesi, işçi ve çıkış kontrol edildi. Fiziksel cihaz ve kişisel hesapla yeni tasarım sınanmadı.
- Sırada Sprint 04 firma bazlı müşteri/tedarikçi şeması ve erişim testi var. Gösterge paneli örnekleri kalıcı veri değildir.


## 25 Aralık 2026 — Denetim düzeltmeleri ve Sprint 03
- Yerel başlangıç kaydı fab1074. Uygulama, şema, iki prototip ve güncel belgeler dahil. .env.local ve eski arşivler hariç. GitHub gönderimi yok.
- 04 tarafından eklenen 5 testin 4 tanesi önce başarısız oldu. 02 tekrarlı reçete satırlarında hazır miktarı, transfer tekrarı tutarlılığını ve sevk toplamı denetimini düzeltti. 00 iki ek sınır testi ve ESLint 10 kurdu. npm run lint, npm run typecheck, npm test (29/29) ve npm run build geçti. Alan hesapları veritabanı eşzamanlılığını kanıtlamaz.
- 03 çoklu üyelikte açık seçim, üstte çıkış, işçi modülü açıklaması ve örnek ekranların ayrımını uyguladı. Edge 320/1366 px demo CSV önizleme ve aktarımda taşma yok. Taklit Auth ile firma seçimi, sahip ve işçi menüleri, boş şube ve çıkış geçti. Supabase sorgusu hesap doğrulaması ve geçmiş giriş gösterdi. Kişisel parola ve e-posta akışı yeniden denenmedi.
- Sıradaki iş Sprint 04 kalıcı müşteri ve tedarikçi kartları için firma bazlı şema ve erişim testleri. 01 önerisi kod ve unvan, iletişim ve adres alanları isteğe bağlı. Aynı işletmenin iki rolde tek kart kullanımı sahada doğrulanmalı. Demo verileri kalıcı değildir.


## 24 Aralık 2026 — Sprint 08, 09 ve 12 saf alan modülleri
- Sprint 08 (`app/src/domain/planning.ts`, `planning.test.ts`): `ST-04` hazır mamul düşümü, `ST-05` fiziksel kullanılabilir ile yoldaki alım ayrımı.
- Sprint 09 (`app/src/domain/purchasing.ts`, `purchasing.test.ts`): kısmi mal kabul ve kalan açık miktar doğrulaması.
- Sprint 12 (`app/src/domain/shipping.ts`, `shipping.test.ts`): V2 teslimat hatası için bağımsız sevkiyat regresyon testi (12 ve 4'lük seferler ayrı), `SV-01` eksik koli kontrolü, `SV-02` fazla teslim reddi, `SV-03` çok kalemli sipariş açıklığı.
- `app/package.json` test komutu 8 test dosyasını çalıştıracak şekilde güncellendi. `npm run typecheck`, `npm test` (22/22) ve `npm run build` geçti (lint komutu yok).
- Doğrulanmayan / açık işler: Sprint 05–09 ve 12 şimdilik saf alan modülleridir; arayüz ekranları, Supabase tabloları/RLS ve gerçek eşzamanlı veritabanı testleri henüz uygulanmadı.
- Sıradaki adım: İstersen Sprint 10–11 ve 13 (üretim/işçi/maliyet) alan modülleri veya Supabase şema/arayüz bağlantısı.

## 24 Aralık 2026 — Sprint 05, 06 ve 07 saf alan modülleri
- Sprint 05 (`app/src/domain/catalog.ts`, `catalog.test.ts`): varyant SKU ayrımı (iki renk karışmaz), takım parça doğrulaması ve adet açılımı.
- Sprint 06 (`app/src/domain/bom.ts`, `bom.test.ts`): `UR-01` hazır yarı mamul düşümü, `UR-02` döngü tespiti, `UR-03` değişmez reçete sürüm anlık görüntüsü.
- Sprint 07 (`app/src/domain/inventory.ts`, `inventory.test.ts`): `ST-02` `idempotencyKey` ile çift kabul engeli ve içerik uyuşmazlık reddi, `ST-03` atomik depo transferi, `ST-07` net üretim düşümü.
- `app/package.json` test komutu 5 test dosyasını çalıştıracak şekilde güncellendi. `npm run typecheck`, `npm test` (15/15) ve `npm run build` geçti (lint komutu yok).
- Doğrulanmayan / açık işler: Bu üç sprint şimdilik saf alan modülüdür; arayüz ekranları, Supabase tabloları/RLS ve gerçek eşzamanlı veritabanı testleri henüz uygulanmadı. Önceki açık işler (canlı hesap denemesi, `YT-02`, özel dosya, eşzamanlı `ST-01`, V2 teslimat hatası, GitHub gönderimi) sürüyor.
- Sıradaki adım: Veritabanı ve arayüz bağlantısı için hangi sprinti (04–07) önce canlıya bağlayacağımızı seçmek veya Sprint 08+ alan modüllerine devam etmek.

## 24 Aralık 2026 — Sprint 04 müşteri, tedarikçi ve toplu aktarım (yerel modül)
- `app/src/domain/parties.ts`: CSV ayrıştırıcı (`,` / `;` / sekme), Türkçe/İngilizce başlık eşlemesi, `AK-01` doğrulamalı önizleme (eksik kod/ad/birim, geçersiz adet, dosya içi ve mevcut kayıtla mükerrer kod) ve tekrar çalıştırıldığında çift kayıt üretmeyen aktarım mantığı eklendi.
- `app/src/domain/parties.test.ts`: 4 yeni birim testi eklendi (`AK-01` önizlemenin mevcut listeyi değiştirmemesi, tekrar aktarımda 0 mükerrer kayıt, müşteri/tedarikçi kod ayrımı, eksik başlık).
- `app/src/PartiesView.tsx`, `app/src/main.tsx`, `app/src/style.css` ve `app/package.json`: Yalnızca `İşletme sahibi` menüsünde görünen **Müşteri ve tedarikçi** sekmesi, tekli kayıt formu, CSV dosya/yapıştırma alanı, `Örnek hatalı veri yükle`, önizleme tablosu ve tekrarlanabilir aktarım düğmesi eklendi. İşçi menüsünde gizli.
- `npm run typecheck`, `npm test` (7/7) ve `npm run build` geçti (lint komutu yok).
- Açık işler / doğrulanmayanlar: Sprint 04 tarayıcı içi görsel testi ve uzak veritabanı (`customers`, `suppliers`, `import_batches` + RLS migration) henüz uygulanmadı. Önceki açık işler (canlı hesap denemesi, `YT-02`, özel dosya, eşzamanlı `ST-01`, V2 teslimat hatası, GitHub gönderimi) sürüyor.
- Sıradaki iş: Onaylanırsa Sprint 04 için Supabase tablo/RLS migration taslağı veya Sprint 05 (ürün, varyant, ölçü birimi ve takım).

## 24 Aralık 2026 — Sprint 03 rol bazlı gezinme kabulü geçti
- `app/src/main.tsx` ve `app/src/style.css` içindeki Sprint 03 arayüz iskeleti doğrulandı; uygulama kodunda değişiklik yapılmadı.
- `npm run typecheck`, `npm test` (3/3 ST-01 yerel hesabı) ve `npm run build` geçti (lint komutu yok).
- Yerel Vite önizlemesinde (`http://127.0.0.1:4173`) doğrulandı: boş e-posta doğrulama hatası, `Atlas Mobilya` (`İşletme sahibi`) menüsü ve depoları, `ST-01` örneği (8/2 ayrılan, 6 açık, 0 serbest), `Çınar Atölyesi` (`İşçi`) geçişinde menünün `Genel bakış` ekranına dönmesi ve yönetici sekmelerinin gizlenmesi, `Görevlerim` boş durumu ve `Demodan çık` dönüşü geçti. Konsol hatası yok.
- `320`, `360`, `768` ve `1366` px genişliklerde iki firma görünümünde de yatay taşma yok. Küçük görsel not: `Firma` `<select>` öğesindeki açılır ok simgesi bazı genişliklerde alt satıra iniyor (düzeltilmedi).
- Açık işler: Gerçek hesapla canlı oturum/rol denemesi, `YT-02`, özel dosya, gerçek eşzamanlı `ST-01`, V2 teslimat hatası ve GitHub gönderimi bekliyor.
- Sıradaki iş: Sprint 04 (müşteri, tedarikçi ve toplu aktarım).

## 24 Aralık 2026 — Sprint 03 gezinme
- app/src/main.tsx ve style.css içinde rol bazlı menü, firma değişiminde sıfırlama, yerel örnek firma ve bağlantı kota uyarısı eklendi. Kişisel e-posta doğrulanmadı. Yeni e-posta gönderilmedi.
- İlk derlemede PowerShell değişken çakışması düzeltildi. Tür kontrolü ve derleme geçti. ST-01 3/3. Edge 320 ve 1366 px örnek sahip, depolar, panel örneği, işçi menüsü, boş görev listesi, çıkış, boş form ve simüle 429 geçti. Yeni menünün gerçek oturumda yükleme ve hata akışları ayrıca sınanacak.

## 24 Aralık 2026 — Sprint 02 firma ve üyelik kabulü geçti
- 00 koordinasyonu, 02 şema, 03 arayüz, 04 SQL testi, 01 ve 05 senaryo incelemesi. Depora-Dev üzerinde 20261224162752_tenant_access uygulandı. Eski projeler değişmedi. app/ içinde Supabase JS 2.121.0, giriş, çıkış ve firma seçimi eklendi.
- npm test 3/3, npm run typecheck ve npm run build başarılı. Lint yok. supabase/tests/tenant_access.sql iki kez geçti, son koşuda anonim yetkiler de sınandı. demo_owner.sql geçici doğrulanmış kullanıcıyla bir üyelik ve bağlı depo üretti, işlem geri alındı.
- Edge 320 ve 1366 px gerçek Auth girişi ve tablo sorguları başarılı. Tek firmalı sahip yalnız kendi firmasını gördü. Çift üyelikte sahibi olduğu firmanın deposu göründü, işçi olduğu firmaya geçince eski depo kalktı. İki çıkışta giriş formuna dönüldü. Yatay taşma yok. Geçici hesap ve firmalar temizlendi, kalıcı kullanıcı açılmadı.
- Açık işler: Supabase sızmış parola denetimi kapalı. YT-02, özel dosya, gerçek eşzamanlı ST-01, V2 teslimat hatası, yerel sıfırdan kurulum ve yedekten dönüş bekliyor. Sorunda istemciyi ayırıp erişimi kısıtla, veri silmeden önce yedek ve düzeltici migration hazırla. GitHub gönderimi yok.
- Sonraki iş Sprint 03 rol bazlı gezinme. Kişisel deneme erişimi için önce yetkili hesap belirlenmeli. Kurulum app/README.md içinde.


## 24 Aralık 2026 — Sprint 02 ortamı hazır
- Ücretsiz proje onayıyla aylık 0 maliyet gösteren Depora-Dev (eu-central-1, afyfztfvuojlmkmhwmym) oluşturuldu. Eski projelere dokunulmadı. app/.env.local Git dışında, yalnız URL ve yayımlanabilir anahtar içeriyor.
- SQL kontrolü başarılı, public şemasında 0 tablo. İlk DNS ve zaman aşımı sorunları sonrası Vite ayarlarıyla Auth settings 200. REST kök adresi gizli anahtar istedi (401), kullanılmadı. Olmayan tabloya normal sorgu beklenen PGRST205 (404) döndürdü. Gerçek kayıt okuma, kullanıcı girişi ve firma ayrımı henüz test edilmedi.
- Sıradaki iş iki işletme için üyelik ve erişim kurallarını tasarlayıp sınamak. Sprint 01 ekranı hâlâ yerel hesap yapıyor.


## 24 Aralık 2026 — Sprint 01 yerel kontrolleri geçti

- Masaüstü Proje/ içinde git apply --check başarılı, ardından Depora-Sprint01.patch uygulandı. Tekrar uygulama. app/ oluşturuldu, docs/DECISIONS.md, TESTS.md ve bu kayıt güncellendi. İki HTML prototipi korundu.
- Windows, Node 24.18.0 ve npm 11.16.0. İlk npm ci ağ kısıtına takıldı. Ağ erişimiyle npm ci --no-audit --no-fund --fetch-retries=0 başarılı. esbuild betik uyarısı verdi. npm test 3/3, npm run typecheck ve npm run build geçti. Lint komutu yok. git check-ignore ile node_modules, dist ve .env doğrulandı.
- ST-01 sıralı önizleme beklenen ve gözlenen miktarlar aynı. 10 panelden 8 ve 2 ayrıldı, serbest 0, açık 6. Edge ilk denemede kısıtlı ortamda açılamadı. İzinli Playwright koşusunda 320 ve 1366 px genişlikte tablo, serbest stok ve yatay taşma kontrolleri geçti. Tekrar için app/ içinde npm run dev çalıştırıp yerel adresi aç.
- Veritabanı ve eşzamanlı ST-01 sınanmadı. Docker, Supabase CLI ve psql PATH üzerinde yok. V2 teslimat hatası açık. GitHub'a gönderim yapılmadı.
- Sıradaki iş Sprint 02 öncesi yalıtılmış PostgreSQL ve kimlik doğrulama ortamını seçmek. Eski sistemlere bağlanma.

## Tarihsel kayıt — Sprint 01 yamasının hazırlandığı ortam

- Depora-Docs.zip rehberinden geçici Linux çalışma alanı kuruldu. Masaüstü bağlı değildi. GitHub main üzerinden rehber alınamadı. Geçici Git deposu yalnız fark üretimi için kullanıldı. Yerel Git bağlantısı ve prototipler doğrulanmadı, değiştirilmedi.
- app/ içinde React, TypeScript, Vite, npm kilidi, ortam örneği, dışlamalar, başlangıç ekranı ve saf adet hesabı eklendi. Karar ve test kayıtları güncellendi.
- Node 24.24.0, npm 11.21.3 ile npm ci --no-audit --no-fund, npm run typecheck, npm test (3/3), npm run build başarılı. npm proxy yapılandırması ve esbuild kurulum betiği uyarıları verdi. Lint tanımlı olmadığı için çalışmadı.
- ST-01 sıralı hesapta beklenen ve gözlenen aynı. 10 fiziksel, 8+2 ayrılan, 0 serbest, 6 açık. Tam dolu stok ve hatalı girdiler de geçti. Sistem Chromium dosyası eksikti. Ayrı Chromium 131 ile Playwright derlenmiş ekranın değerlerini ve yatay taşma olmadığını 320 ve 1366 pikselde doğruladı.
- Docker, Supabase CLI ve psql PATH üzerinde bulunamadı. Gerçek eş zamanlılık, kalıcılık ve işletme ayrımı sınanmadı. V2 teslimat hatası açık.
- Sıradaki tek iş yamayı asıl repoda kontrol edip uygulamak ve app/README.md adımlarını tekrarlamak. Geri almak için sonraki düzenlemeleri koruyarak git apply -R --check ve ardından git apply -R ile aynı yamayı kullan.
- Sprint 02 başlamadı. Giriş koşulları doğru repo ve Git bağlantısının doğrulanması, Sprint 01 kontrollerinin orada geçmesi ve eski sistemlerden yalıtılmış yeni geliştirme veritabanı ile Auth ortamının hazır olması.

## 24 Aralık 2026 — Sprint 01 öncesi

- Tamamlanan iş: Ön planlama, iki HTML demosu ve 12 dosyalık rehber.
- Sıradaki tek iş: [Sprint 01 başlangıç komutunu](ROADMAP.md) kullanarak yerel uygulama iskeletini ve ilk saf hesap testini kur.
- Açık hata: V2, 12 ve 4 masalık ayrı sevkiyatları tek teslim onayında birleştiriyor. [Atlas Masa denemesi](TESTS.md) ile takip et.
- Henüz yapılmadı: Yeni uygulama, veritabanı, otomatik kabul testleri, işletme pilotu ve yayın.
- Paralel iş: Bir atölyede son geciken siparişi [görüşme sorularıyla](PRODUCT.md) incele.

Her oturumda bu özeti güncelle ve aşağıya tarihli bir kayıt ekle.

### İlk incelemenin tarihsel özeti

- Ürün keşfi, rakip incelemesi, 30 başlıklı ön planlama ve iki yerel HTML prototipi var. 30 başlığın görüşülmesi, üretime hazır bir teknik tasarım veya çalışan ERP anlamına gelmiyor.
- Depora.html ilk taslak. Depora-v2.html etkileşimli referans. İkisini de koru. Yeni uygulamaya demo kodunu taşımadan önce davranışı incele.
- V2'de altı ekran, tek örnek sipariş, bellekte tutulan sayaçlar ve sabit ürün reçetesi var. Yenileme veriyi sıfırlar. Kullanıcı, kalıcı veri, gerçek yetki denetimi ve çoklu işletme henüz yok.
- İlk çalışma alanı kontrolünde Git deposu ve uygulama iskeleti yoktu. Node 24.18.0 ve npm 11.16.0 görüldü. Docker ile Supabase CLI komutları PATH üzerinde bulunamadı. Yeni oturumda tekrar kontrol et. Bunları kurulu veya tamamen yok varsayma.
- Önceki Supabase Depora projesi son kontrolde pasifti. Önceki n8n akışları ve eski şema yalnızca tarihsel referans. Eski projeyi canlandırma, üzerine migration uygulama, eski kimlik bilgilerini taşıma. Başka isimli projeleri hedef seçme.
- V2'nin 320, 360, 768 ve 1366 piksel genişliklerinde önceki taşma testleri gerçek cihaz, erişilebilirlik, güvenlik veya çok kullanıcılı çalışma testi sayılmaz.
- Gerçek işletme görüşmesi, ödeme isteği, ürünün kullanılabilirliği ve teslim süresi henüz doğrulanmadı. Önceki 3–5 ay tahmini teslim taahhüdü değildir.

### İlerleme kaydı şablonu

```markdown
## Tarih — Sprint ve iş adı
- Amaç ve kabul testi kimliği
- Başlangıç durumu
- Değiştirilen dosyalar
- Çalıştırılan komutlar ve sonuçları
- Manuel denenebilecek adımlar
- Karar, gerekçe ve varsa geri dönüş yolu
- Doğrulanmayan noktalar
- Sıradaki tek adım
```

[Belge dizini](../README.md)

## 24 Aralık 2026 — Aşama 00, yerel sohbet düzeni
- Masaüstü Depora projesinde 00 NEW Orkestra Şefi ve 01–05 uzmanlık sohbetleri açıldı. Görev dağılımı [devir notunda](YONETIM_DEVIR.md). Tek çalışma kökü Proje/.
- Git HEAD 1a4116e. Rehberler, demolar ve yama henüz Git takibinde değil. ZIP içindeki 12 dosya yerel karşılıklarıyla aynı. Node 24.18.0 ve npm 11.16.0 bulundu. Docker ve Supabase CLI PATH üzerinde bulunamadı.
- git apply --check Depora-Sprint01.patch başarılı. Yama uygulanmadı, uygulama testi çalıştırılmadı. Sıradaki iş Sprint 01 yamasını inceleyip yerelde uygulamak ve ST-01 hesabını doğrulamak.

### 24 Aralık 2026 — Oturum sürekliliği
- AGENTS.md içine görevle ilgili yerel becerileri doğrudan okuma kuralı eklendi. Dört SKILL.md okunabildi. git ls-remote ile GitHub main ve yerel HEAD eşleşti (1a4116e). Yazma erişimi ve tüm beceri araçları sınanmadı. Sprint 01 hâlâ sırada.


### 24 Aralık 2026 — Sprint 02 bağlantı kontrolü
- GitHub main okuma kontrolü ilk DNS hatasından sonra geçti (1a4116e). Supabase hesap erişimi var. Eski Depora pasif, yeni geliştirme projesi yok. app/ içinde sadece boş .env.example bulunuyor. Docker ve Supabase CLI PATH üzerinde bulunamadı.
- Sonraki adım geliştirme ortamını seçmek. Bulut seçilirse önce kuruluş ve maliyet doğrulanacak. Herhangi bir uzak veritabanı değiştirilmedi.



### Sprint 02 — İlk demo hesabı
- Kullanıcının onayıyla Depora-Dev Auth e-posta bağlantısı gönderildi. Yeni kullanıcı UUID değerine Öztürk Mobilya, Merkez, Ana Depo ve owner üyeliği atandı. Sorguda eşleşme doğrulandı. E-posta doğrulaması ve kişisel şifre kaydı kullanıcıda, henüz sınanmadı.
- app/src/main.tsx ve supabase.ts içinde e-posta dönüşünde şifre belirleme eklendi. localhost:3000 çalıştı. Tür kontrolü, derleme ve 3 birim testi geçti.
- Kullanıcı isteğiyle Öztürk Mobilya sahipliği yeni Auth hesabına aktarıldı. Eski hesapta 0, yenisinde 1 aktif üyelik doğrulandı. Yeni bağlantı gönderildi. Şifre atanmadı.
- Sprint 02 giriş düzeltmesi. main.tsx ve style.css içinde boş alan uyarıları ve kayıtlı hesap için ilk giriş bağlantısı eklendi. Edge localhost:3000 boş form, eksik parola ve taklit OTP yanıtı geçti. Tür kontrolü, derleme ve 3 hesap testi geçti. Yeni e-posta gönderilmedi, kişisel doğrulama bekliyor.

- Sprint 03 kullanıcı tercihiyle Supabase oturum kalıcılığı ve otomatik yenileme açıldı. Demo tercihi ayrıca saklanır. Tür kontrolü, derleme ve 3 test geçti. Edge geçici profil ve taklit Auth yanıtıyla yenileme, yeniden açma ve çıkış sınandı. Kişisel hesap doğrulaması ayrı.
- Sprint 03 Oturumu açık tut. 03 formu ekledi, 04 riskleri değerlendirdi, 00 Supabase depolamasını bağladı. İlk eksik fonksiyon hatası entegrasyonla çözüldü. Tür kontrolü ve derleme geçti. Geçici Edge profili ve taklit Auth ile kalıcı giriş, yeniden açma, çıkış, sekmelik giriş ve tekrar açılış geçti. Gerçek e-posta dönüşü sınanmadı. AGENTS.md içine her görevde uzman sohbet ihtiyacını değerlendirme tercihi eklendi.
- Sprint 03 oturum denetimi. app/src/main.tsx ve supabase.ts giriş anındaki seçimi uygular, eski anahtarı temizler, yenilemede mevcut saklama türünü korur. Geçici Edge profili ve taklit Supabase ile A kalıcı giriş ve tarayıcı yeniden açılışı, çıkış, B geçici giriş, eski anahtar, iki sekmede farklı seçim, sayfa ve token yenileme, tarayıcı kapanınca oturumun kaybolması geçti. Taklit e-posta dönüşü aynı tarayıcıda açık ve kapalı seçimle, başka profilde geçici oturumla geçti. Gerçek e-posta sağlayıcısı ve kişisel hesap sınanmadı. Tür kontrolü, derleme ve 3 birim testi geçti. 04 bağımsız kontrole çağrıldı.
- 04 ikinci incelemesi sonrası yenileme ve çıkış yalnız ilgili depolama kaydını değiştiriyor. Sekme bildiriminde yerel oturum yeniden okunuyor. Son Edge koşusunda iki açık sekmede B geçici ve A kalıcı hesap farklı kaldı, B yenileme ve çıkışından sonra A yeniden yüklenebildi. E-posta dönüşleri ve A/B tekrar açılış testleri yeniden geçti. Taklit Auth kullanıldı. Son tür kontrolü ve derleme başarılı.
- 25 Aralık 2026 — Temiz 00 sohbeti için docs/YONETIM_DEVIR.md güncellendi. Sprint 04 uzak kurulum onayı açık.
