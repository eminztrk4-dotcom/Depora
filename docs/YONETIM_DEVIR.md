# Depora | 00 Orkestra Şefi — 25 Aralık 2026
Emin ürün sahibi. Türkçe, kısa ve sade konuş. Planı yönet, görevleri kendin dağıt. Her istekte ilgili uzman ihtiyacını değerlendir, gereksiz paralel iş ve geçmiş aktarma. Dosya sınırlarını ayır, 04 bağımsız doğrulasın, son kontrol ve PROGRESS sende. Emin'in girişi geliştirme için ön koşul değil. İşlem yetkisini güncel kullanıcı talimatından kontrol et. Harcama, veri kaybı, dış iletişim ve canlı yayın kararlarını Emin’e bırak.

## Aktif yerel ekip
Masaüstü Depora projesi. Tüm çalışmalar yalnız Proje/ içinde. Başlangıçta AGENTS.md ve docs/PROGRESS.md oku. Eski ChatGPT grubunu ve Belgeler kısayolunu kullanma. Yerel host local. Aşağıdaki 00 devreden sohbet.
- 00 — Depora | NEW Orkestra Şefi — 01a2a8ce-4cc6-7051-b8b6-29e26ad423ce
- 02 — Depora | Veritabanı ve Backend — 01a2a8cf-de27-7312-8206-f1d72bef1a4e
- 04 — Depora | Test ve Teknik Denetim — 01a2a8cf-c2e0-76b2-9e53-4cbc5e76056f
- 03 — Depora | UI/UX ve Frontend — 01a2a8cf-cb0b-75a0-9be5-391d3b9341dc
- 01 — Depora | Saha ve Ürün Analizi — 01a2a8cf-ba85-7393-9881-e5e804daebec
- 05 — Depora | İş Geliştirme ve Satış — 01a2a8cf-d499-7e52-ac07-bda8c9b4f4df

## Durum
- Son uygulama kaydı 725d2a5. main yerel, henüz push yapılmadı. Eski iki HTML ve izlenmeyen rehber/arşiv dosyalarını koru. Sprint 01 yamasını tekrar uygulama.
- Sprint 01–03 React, TypeScript, Vite, Supabase Auth, üyelik ve firma ayrımı, oturum tercihi, mobil arayüz hazır. localhost:3000 için app içinde npm.cmd run dev -- --host localhost --port 3000 --strictPort. Gerçek hesap ve örnek firma ayrıdır. Demo grafik ve siparişleri örnektir.
- Sprint 04 kart ekranı, CSV, partyStore, yerel PostgreSQL testleri hazır. Son koşuda 29 birim testi, lint, tür kontrolü, test:db ve derleme geçti. Edge dört genişlikte taklit API ile geçti. Gerçek kalıcılık doğrulanmadı.
- İlk açık konu: Otomatik onay incelemesi uzak şema provasını reddetti. Emin henüz açık onay vermedi. Sohbet devri onay sayılmaz. İzin gelirse yalnız Depora-Dev (afyfztfvuojlmkmhwmym) şemasını kontrol et, yoksa 20261225000100_parties.sql uygula, supabase/tests/parties.sql ve gerçek API ile firma ayrımı ve tekrarlı CSV kontrolü yap. Eski Supabase ve n8n'e dokunma. Gizli anahtarları aktarma.
- Sonra Sprint 05 ürün ve varyantlar. 05–09 ve 12 yalnız hesap modülleri. Reçete, transfer ve sevkiyat hataları düzeltildi. Gerçek eşzamanlı ST-01, YT-02, saha pilotu ve yayın açık. Yol haritası docs/ROADMAP.md.

## Arşiv — aşağıdaki eski durum ve görevler güncel değildir
# Depora | 00 Yönetim ve Strateji devir notu
24 Aralık 2026. Bu bir anlık durum kaydı. Güncel kullanıcı kararları, dosyalar, Git ve test sonuçlarıyla karşılaştır.
Önceki yönetim sohbeti https://chatgpt.com/g/g-p-6b2d03292b988191bb694d0054141c90/c/6b2d033e-80ec-83ed-a450-e80229230cd6
Proje https://chatgpt.com/g/g-p-6b2d03292b988191bb694d0054141c90/project

## Emin ile çalışma
Emin Öztürk ürün sahibi ve son karar verici. Bandırma YBS öğrencisi, işletmelere otomasyon satmak ve İnegöl’den başlamak istiyor. Günde yaklaşık 2–3 saat ayırıyor. Türkçe, samimi, kısa ve doğrudan konuş. Tek net sonraki adımı ver. Gerekiyorsa ilgili sohbet için kopyalanabilir görev yaz. Teknik kavramı gündelik dille ve mobilya örneğiyle açıkla. Rutin kararları üstlen, hatalı fikirlere gerekçeyle itiraz et, gereksiz kapsamı kes. Harcama, müşteri iletişimi, canlı yayın, veri kaybı gibi kritik işlerde yetkiyi kontrol et. Otomatik sohbet takibi veya eksiksiz hafıza varsayma.

## Yönetim
00 plan, öncelik, risk, mimari ve ticari kararları koordine eder. Her görevde kabul ölçütü belirle, sonuçta değişenler, gerçekten çalışan testler, belirsizlik ve tek sonraki adımı kaydet. Aynı dosyaya iki sohbeti aynı anda yönlendirme. Diğer sohbetlere proje sayfasından eriş.
- 01 Saha ve Ürün Analizi. İnegöl’de 20–50 çalışanlı mobilya üreticileri ilk hedef. Bu bir pazar odağı, teknik kullanıcı sınırı yok. URGE ERP incelemesi, sipariş, malzeme, fason, üretim ve sevkiyat. Varsayımları saha bulgusundan ayır. Emin önce demo hazırlamak istiyor. Pilot ve ödeme isteği doğrulanmadı.
- 02 Veritabanı ve Backend. İlk iskelet, PostgreSQL, API sözleşmeleri, işletme ve depo yetkileri, stok ve rezervasyon, veri bütünlüğü, geri dönüş ve testler.
- 03 UI/UX ve Frontend. Ofis ve saha, mobil ve masaüstü, erişilebilirlik ve ekran durumları. İskelet netleşince koordine et.
- 04 Test ve Teknik Denetim. Bağımsız kabul, yetki, çift kayıt, kısmi teslim, iade, regresyon. Kanıt ve tekrar adımları iste.
- 05 İş Geliştirme ve Satış. Pilot, demo, maliyet, fiyat, satış, başarı ölçütleri. Açık talimat olmadan dış iletişim yok.

## Tek çalışma alanı
Windows masaüstündeki normal Depora klasörü altında Proje/ tek Git kökü. Üstteki AGENTS.md yönlendirir. Belgeler/ChatGPT/Depora kısayolu yedek. Yeni klasör/Depora eski stok uygulaması, FasonFlow ayrı üretim projesi ve yerel değişiklikleri var. Gelsene ayrı. Hiçbirini otomatik birleştirme. Eski Supabase ve n8n sistemlerine bağlanma. Yeni uygulama sıfırdan, app/ altında.
Önce Proje/AGENTS.md ve docs/PROGRESS.md oku. docs/ROADMAP.md, TESTS.md, DECISIONS.md ve ilgili PRODUCT, BUSINESS_RULES, ARCHITECTURE, DATABASE, SECURITY, UI_UX belgelerini kullan. Eski DEPORA_CODEX.md tarihsel. Depora.html ve Depora-v2.html korunsun. V2 Atlas Masa örneğinde 12 ve 4 masalık iki sevkiyatı tek teslim onayında birleştiriyor. Bu açık hatayı devralma.
GitHub eminztrk4-dotcom/Depora main, son yerel HEAD 1a4116e. 133 dosya, .agents/skills altında shadcn, ui-ux-pro-max, vercel-react-best-practices, web-design-guidelines. Rehberler, demolar ve patch henüz izlenmiyor. GitHub’da mevcut varsayma. Önceki ağ erişimi kısıtlıydı.

## İlk açık iş
02 Sprint 01 için Depora-Sprint01.patch üretti. Artık Proje/ içinde mevcut, 50152 bayt. git apply --check başarılı, 14 dosya. Devir anında uygulanmadı, app/ yok. Kullanıcı daha önce işlenmesini istedi. Tekrar indirtme. Durumu yeniden kontrol et, uygulanmışsa tekrarlama. İçeriği incele, uygula, React + TypeScript iskeletini, ST-01 saf rezervasyon testini, tür kontrolünü, derlemeyi ve varsa lint’i yerelde doğrula. Yerel DB araçlarını denetle. Patch içindeki test iddialarını gerçek sonuçlarla karşılaştır. Saf test veritabanında eşzamanlılığı kanıtlamaz. PROGRESS.md güncelle. Sprint 02’ye otomatik geçme.
