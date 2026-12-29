# Veritabanı taslağı

## Veri modeli taslağı

İsimler öneridir. Bu envanter uygulanmış şema değildir. İlgili tabloyu kendi kullanım senaryosu geldiğinde ekle. İlk günde tamamını oluşturma.

| Grup | Olası tablolar | Kritik ilişki |
|---|---|---|
| Firma | organizations, branches, warehouses | Firma → şube → depo |
| Erişim | memberships, roles, member_roles, branch_access | Kullanıcı → işletmedeki üyelik → rol ve şube |
| Ticari kartlar | customers, suppliers, supplier_items | Malzeme başına çoklu tedarikçi |
| Katalog | products, variants, units, kit_components | Stok varyant seviyesinde |
| Ürün yapısı | bom_versions, bom_lines, route_versions, operations | Sürüm → bileşen ve üretim adımları |
| Satış | orders, order_lines, order_revisions | Kalemde varyant, fiyat, miktar, tarih |
| Depo | stock_movements, stock_reservations, transfers | Her hareket kaynak belgeye bağlı |
| Satın alma | purchase_orders, purchase_lines, receipts, receipt_lines | Bir alım birçok kabul |
| Üretim | production_orders, work_orders, work_events, material_issues | Her olay ilgili iş ve kişiyle bağlı |
| Kalite | defects, rework_events | Hatalı miktarın son durumu |
| Lojistik | packages, shipments, shipment_lines, delivery_events | Her seferde kalem ve teslim ayrı |
| Maliyet | cost_snapshots, labor_rates | Geçmiş fiyat ve oranlar değişmez |
| İzleme | audit_events, attachments, notifications, import_batches | Kayıt ve işletmeye göre erişim |

Her iş tablosunun firma aidiyeti doğrulanır. Yalnız tek bir kimlik alanına güvenme. Başka firmaya ait depo, varyant veya müşteri ile ilişki kurulmasını veritabanı seviyesinde engelle. İşletme içi kodlar ilgili kapsamda benzersiz olsun. Saatleri tutarlı sakla, teslim gününü işletmenin yerel tarihinde göster. Parada ve kesirli ölçülerde hassas ondalık türler kullan.

## Şema değişikliği kontrolü

1. Etkilenen [iş kuralını](BUSINESS_RULES.md) ve test kimliğini seç.
2. Firma kapsamı, birim, miktar, benzersizlik ve belge ilişkilerini tanımla.
3. Yeni migration ile şemayı ve [yetki kurallarını](SECURITY.md) birlikte uygula.
4. Boş yerel ortamda sıfırdan kurulum ile örnek verili ortamda yükseltmeyi ayrı dene.
5. Geri dönüşü ve çalışan testleri [ilerleme kaydına](PROGRESS.md) yaz.

[Belge dizini](../README.md)

## Sprint 02 — Uygulanan şema
Depora-Dev üzerinde 20261224162752_tenant_access.sql uygulandı. organizations, branches, warehouses, memberships tabloları UUID kullanır. Şube ile depo aynı firma içinde bileşik yabancı anahtarla bağlanır. Üyelik anahtarı firma ve kullanıcı çiftidir. active varsayılan false, roles dizisi owner ve worker destekler. Yetkili ilk kurulum için supabase/demo_owner.sql kullanılır. Yeni müşteri verisi girilmeden önce örnek verili yükseltme ve geri yükleme ayrıca sınanmalıdır.
Sprint 04 yerel şema: public.parties tablosunda firma, tür ve Türkçe küçük harfe çevrilmiş kod birleşimi benzersizdir. Müşteri ve tedarikçi aynı kodu kullanabilir. Pasif kart kodu korunur. Adet yalnız CSV doğrulamasında kullanılır. Uzak kurulum durumu için PROGRESS kaydına bakın.

Sprint 05 yerel katalogda products, variants ve kit_components kullanılır. Birim ürün üzerinde adet, panel, paket, kg, m veya m2 olarak tutulur. Firma içinde ürün kodu ve varyant kodu ayrı ayrı benzersizdir. create_catalog_product ürün, varyant ve parçaları tek işlemde kaydeder. Takım başka bir takımı içeremez.

Sprint 05 ürün detayları products üzerinde category, purchase_price ve sale_price (TL, 14 basamak, 2 ondalık), min_stock (14 basamak, 3 ondalık), photo (en fazla 100000 karakter JPEG veri adresi), active alanlarıdır. Fotoğraf tarayıcıda küçültülür. Pasif ürün eski takımlarda kalır ve yeni takıma eklenemez.

Sprint 06 production_versions firma ve varyant bazında reçete (bom) ve rota (route) sürümlerini bağımsız saklar. Kesimler reçeteye bağlıdır. Her alt reçete kayıtta childVersionId ile sabitlenir. Alt reçetesi olmayan parça ihtiyacı kendi birimiyle gösterilir.

Sprint 07 stock_events değişmez günlüktür. Firma ve istek kimliği benzersizdir. Fiziksel stok kaynağın physical_delta toplamı ve gelen transfer miktarlarının toplamıdır. Ayrılan stok reserved_delta toplamıdır. Transfer tek olayda iki depoyu etkiler. Sayım mutlak miktardan fark üretir. Referans rezervasyonu belgeye bağlar.

Sprint 08 yerel orders müşteri ve depoyu, order_lines varyant, fiyat, hazır miktar ve üretim gerekiyorsa reçete/rota sürümünü tutar. stock_events.order_line_id rezervasyonu sipariş satırına bağlar. approve_sales_order tek işlemde mevcut stok günlüğünü kullanır.

Sprint 09 purchase_orders tek malzeme ve isteğe bağlı satış satırı içerir. purchase_receipts her kabulü stok girişine bağlar. Yoldaki miktar fiziksel değildir. Siparişe bağlı kabul aynı işlemde rezervasyon yapar.

Sprint 10 production_batches satış satırını, work_orders sabit rotanın adımlarını ve work_events kısmi başlangıç ve sağlam miktarları saklar. Satıra bağlı release ve partiye bağlı issue aynı işlemde yazılır.

Sprint 11 work_orders atama ve süre durumunu, task_events atama ve çalışan bildirimlerini tutar. Sadece sağlam adet sonraki adıma aktarılır.

Sprint 12 yerel şema, üretim kabulü ve sevkiyat kayıtlarını sipariş satırına bağlar. Teslim ikinci stok hareketi yaratmaz.

Sprint 13 cost_reports sipariş satırına bağlı tarihli plan ve gerçekleşen girdilerini saklar. TL ve kuruş bazında satır yuvarlaması kullanılır.
