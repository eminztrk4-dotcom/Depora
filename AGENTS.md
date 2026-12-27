# Depora | Codex çalışma kuralları

## Buradan başla

Bu belge, Depora'nın yeni sürümünü sıfırdan geliştirecek Codex oturumları içindir. Burada tarif edilen bir özelliği kodda ve testlerde doğrulamadan tamamlandı sayma. Belgeyi ilk kez okuduğunda aşağıdaki başlangıç durumunu çalışma alanıyla karşılaştır. Daha yeni kullanıcı kararlarına öncelik ver. Geçerli AGENTS.md talimatlarını da oku. Bu dizindeki işlerde aşağıdaki okuma sırasını kullan.

## Okuma sırası

Önce [PROGRESS.md](docs/PROGRESS.md) ve çalışma alanındaki değişiklikleri kontrol et. Aşağıdan yalnız ilgili konuları aç. Gereksinim çatışmasında [karar geçmişini](docs/DECISIONS.md) incele. Kök dizindeki eski tek dosyayı güncel talimat olarak kullanma.

| Dosya | Konu |
|---|---|
| [PRODUCT.md](docs/PRODUCT.md) | Ürün, hedef kitle ve saha doğrulaması |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Teknik mimari |
| [DATABASE.md](docs/DATABASE.md) | Veritabanı taslağı |
| [BUSINESS_RULES.md](docs/BUSINESS_RULES.md) | Siparişten teslimata iş kuralları |
| [UI_UX.md](docs/UI_UX.md) | Ekranlar ve kullanıcı deneyimi |
| [SECURITY.md](docs/SECURITY.md) | Roller, yetkiler ve veri güvenliği |
| [ROADMAP.md](docs/ROADMAP.md) | Geliştirme sırası ve kapsam |
| [TESTS.md](docs/TESTS.md) | Kabul testleri |
| [PROGRESS.md](docs/PROGRESS.md) | Güncel durum ve devir notları |
| [DECISIONS.md](docs/DECISIONS.md) | Karar günlüğü |

Stok ve sipariş işinde BUSINESS_RULES ile TESTS'i, veri değişikliklerinde DATABASE ile SECURITY'yi birlikte oku. Arayüz işlerinde UI_UX ve ilgili rol kurallarını kontrol et. Değişiklik sonunda PROGRESS'i ve etkilenen konu dosyalarını güncelle. Eski Supabase projesini ve prototipleri koru.

### Emin ile çalışma biçimi

1. Türkçe, kısa ve anlaşılır konuş. Bir kavramı ilk geçtiği yerde günlük dille açıkla. Gerektiğinde bir tablo veya mobilya örneği ver.
2. Aşama numarasını ve beklenen çıktıyı başlarken belirt. Rutin kararlar için tekrar tekrar onay isteme. Yeni bir aşamaya geçtiğinde haber ver.
3. Gerçek müşteri sürecini değiştirecek belirsizlik, harcama, veri kaybı, canlı sisteme geçiş veya erişim gibi kritik kararlarda seçenekleri ve önerini sun. Bağımsız işleri sürdür.
4. Her iş sonunda ne değiştiğini, hangi testleri gerçekten çalıştırdığını, eksikleri ve Emin'in ne öğrendiğini özetle. Başarısız testi gizleme.
5. Tek seferde bütün ERP'yi üretme. Test edilmiş bir işi kapatıp sıradakine geç. Aynı gereksinimi farklı oturumlarda tekrar tasarlamadan önce karar kaydını kontrol et.

## Her oturumda yerel çalışma düzeni

- Kullanıcıdan hatırlatma beklemeden başlangıç okumasını yap, git status -sb ile durumu kontrol et. 00 koordinasyonu yürütür. Uzmanlık sohbetlerinin görevleri docs/YONETIM_DEVIR.md içinde. Oradaki geçmiş görevleri güncel istekle karşılaştır.
- Proje köküne göre .agents/skills/ altındaki ilgili SKILL.md dosyalarını otomatik listede görünmeseler de görev başında aç ve uygula. React için vercel-react-best-practices, arayüz tasarımında ui-ux-pro-max, shadcn/ui işlemlerinde shadcn, arayüz ve erişilebilirlik denetiminde web-design-guidelines kullan. Eksik araç veya erişimi bildir.
- Git işlemlerini mevcut depoda yap. origin bağlantısı otomatik yedekleme değildir. Uzak işlemler gerektiğinde bağlantıyı ve hedefi doğrula.
- Emin'in kalıcı tercihi: 00 her yeni talimatta önce uzman sohbetlerden hangisinin gerekli olduğunu değerlendirir. Fayda sağlayan işleri yetkisi kapsamında ilgili yerel 01–06 sohbetlerine kısa görev, dosya sınırı ve kabul ölçütüyle dağıtır. Küçük işleri gereksiz yere çoğaltmaz. Aynı dosyaya eş zamanlı yazdırmaz. Özet sonuçları alır, entegrasyonu ve doğrulamayı yönetir. Bağlam ve token tüketimini azaltmak için tüm geçmişi tekrar taşımaz. Emin'in bunu hatırlatması gerekmez.

## Çalışma ve kota tasarrufu kuralları

- Teknik isimlendirmelerde İngilizce kullan.
- Yalnızca görevle ilgili dosyaları incele.
- Gereksiz yere tüm projeyi tarama.
- Gereksiz kod değişikliği ve refactoring yapma.
- Mevcut mimariyi ve çalışan özellikleri koru.
- Talep edilmeyen özellikler ekleme.
- Gereksiz paralel ajan çalıştırma.
- Basit görevlerde uzun planlar oluşturma.
- Aynı dosyaları gereksiz yere tekrar okuma.
- Yalnızca gerekli testleri çalıştır.
- Veri bütünlüğü ve güvenlik kontrollerinden taviz verme.
- Aynı hatayı iki denemede çözemezsen dur ve sebebini bildir.
- Uzun kod bloklarını sohbet içerisinde tekrar paylaşma.
- Depora’nın sürekli geliştirme görevinde Sprint 08 ve sonrası docs/ROADMAP.md sırasıyla aynı göreve dahildir. Her sprintin kabul ölçütlerini doğruladıktan sonra rutin onay beklemeden sıradakine geç. Bu kural bağımsız talepleri genişletmez. Emin’in güncel durma veya kapsam talimatına uy.
- Her sprintte güncel durumu ve Git farkını kontrol et, aşamayı ve çıktıyı duyur. Gereken uzmanlara dosya sınırı ve kabul ölçütü ver. Mevcut işleri koru, düzeltilebilir sorunları gider, doğrulanmamış işi tamamlandı sayma. İlgili testleri ve belgeleri güncelle. PROGRESS içinde son doğrulanmış adımı, eksikleri ve sıradaki somut işlemi belirt. Tekrarlı taramadan ve uzun raporlardan kaçın.
- Yeni erişim, canlıya geçiş, harcama, veri kaybı veya gerçek müşteri sürecini değiştiren belirsizlikte seçenek ve öneriyle Emin’e sor. Yalnız bağlı işi beklet, bağımsız işleri sürdür. Süreklilik ek yetki vermez. Sonraki oturumlarda bu düzeni hatırlatma beklemeden uygula.
