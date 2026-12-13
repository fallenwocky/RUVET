# RUVET.

[English](README.md)

**Anime ve illüstrasyon görsel modelleri için prompt hattı.** Bir resmi anlat, kullandığın görsel modelleri seç; RUVET. her model için o modelin kendi dilinde bir prompt yazar. Sonra promptu denetler, ikinci bir geçişle kontrol edip düzeltir ve render sonuçlarından öğrenir. SAPPHIRE Vision Architect v15 prompt sistemini Claude üzerinde çalıştırır; istersen ücretsiz olarak yerel bir modelle (Ollama, LM Studio) ya da hiç model gerektirmeyen basit bir çevrimdışı kural setiyle de çalışır ([Ücretsiz kullan](#ücretsiz-kullan)). Görsel üretmez.

<p align="center">
  <img src="screenshots/phone-studio.png" alt="Telefonda bir sonuç: hat adımları, lehçe ve sadelik kontrolleri, eleştirmenin düzelttiği prompt" width="300">
</p>

## Dene

| Elinde ne var | Ne yap | Ücret |
| --- | --- | --- |
| Ödeme yapmak istemiyorum | Web uygulamasını aç, ilk ekranda *Offline* seç; bilgisayarında Ollama ya da LM Studio varsa *Local model* seç ([Ücretsiz kullan](#ücretsiz-kullan)) | ücretsiz |
| Henüz hiçbir şey | Web uygulamasını aç ve *Watch a recorded run* düğmesine bas, ya da adresin sonuna `?demo` ekle. İlk örnek, gerçek denetim ve eleştirmen adımından geçerek Illustrious ve Flux için oynar | ücretsiz, anahtarsız |
| Claude aboneliği | claude.ai'de oturum açıkken [Claude artifact](README.md#open-the-artifact) bağlantısını aç | kendi Claude planın |
| Anthropic API anahtarı | `docs/` klasörünü GitHub Pages'te yayınla (derleme yok) ya da `npm run serve` çalıştır, sonra anahtarı Ayarlar'a gir | kullandıkça, kendi anahtarınla |
| Hazır promptlar ya da renderlar | `node bin/ruvet-lint.js --model illustrious renders/*.png` ya da GitHub Action | ücretsiz, çevrimdışı |

## Benzerlerinden farkı

Benzer araçlar (TIPO, tagcomplete, prompt-all-in-one, dynamic prompts) A1111 ya da ComfyUI içine kurulur ve ya promptu genişletir ya da etiket seçmeye yardım eder. RUVET.:

- Yazmadan önce sahneyi planlar ve renderın bozulma riskini puanlar.
- Aynı fikri etiket, karma ve açıklama modelleri için ayrı kurallarla yazar (Illustrious, NoobAI, Pony, Anima, Flux, Midjourney ve diğerleri).
- Kendi çıktısını denetler ve düzeltir; etiketleri Danbooru listesine göre kontrol eder.
- Promptu editörünün dışında da denetler: komut satırında, CI'da ve PNG içindeki üst verilerde.
- Render sonuçlarından öğrenir.
- Tarayıcıda çalışır, kurulacak bir şey yoktur.

Karşılığında en iyi sonuç için Claude ya da yetenekli bir yerel model gerekir; çevrimdışı mod basittir. Denetleyici, demo ve çevrimdışı mod ücretsizdir. Ayrıntılı tablo [README.md](README.md#what-it-does-that-similar-tools-dont) ve [COMPARISON.md](COMPARISON.md) içinde.

## Ücretsiz kullan

En iyi promptları Claude yazar, ama tek seçenek o değil. Web uygulamasının ilk ekranında (ve *Settings → Writes the prompts* altında) üç seçenek var:

| | Kalite | Ücret | Gereken |
| --- | --- | --- | --- |
| **Claude API** | en iyi | kullandıkça, kendi anahtarınla | Anthropic API anahtarı |
| **Local model** | yetenekli bir modelle iyi; modele göre değişir | ücretsiz | bilgisayarında çalışan Ollama ya da LM Studio |
| **Offline** | basit | ücretsiz | hiçbir şey |

Claude artifact sürümünde Claude ve Offline vardır. Yerel model yalnızca web uygulamasında çalışır, çünkü artifact sayfası bilgisayarına erişemez.

### Çevrimdışı, modelsiz

Tarayıcıda çalışan kural tabanlı bir derleyici (`docs/offline.js`). Fikrini okur, Danbooru'nun tanıdığı kelimeleri alır ve her modelin sabit kısımlarını doldurur: kalite ve derecelendirme etiketleri, standart negatif, kadraj, ışık ve stil cümleleri, Midjourney parametreleri. Denetim her zamanki gibi çalışır; eleştirmen adımı denetleyicinin güvenli düzeltmesidir. Anında çalışır, aynı fikre her seferinde aynı promptu verir ve hiçbir yere bir şey göndermez.

Bir modelin yaptığının çok azını yapar: sahneyi kurmaz, ışık kaynağı seçmez, hikâye uydurmaz; prompt aşağı yukarı senin yazdığını söyler. *Spark* çalışır (sabit kelime listelerinden), yapıştırılan bir promptun denetimi ve onarımı da denetleyicinin güvenli düzeltmelerini uygular. Sohbet (discuss) modu, görsel analizi ve render incelemesi için bir model gerekir; uygulama bunu söyler.

### Ollama ile yerel model

1. [Ollama](https://ollama.com)'yı kur ve uzun talimatları iyi izleyen bir model indir, örneğin `ollama pull qwen3:14b` (yaklaşık 9 GB; daha küçük bir ekran kartında `qwen3:8b` dene). Büyük modeller RUVET.'in biçimine daha iyi uyar; çok küçük modeller çoğu zaman biçimi bozar.
2. Sunucuyu sayfanın erişebileceği şekilde başlat:
   - Web uygulamasını kendi bilgisayarında çalıştırıyorsan (`npm run serve`, `http://localhost:8080`) düz `ollama serve` (ya da Ollama uygulaması) yeterli; Ollama `127.0.0.1` ve `localhost` sayfalarını varsayılan olarak kabul eder. Reddederse adresi aşağıdaki gibi ekle.
   - Yayınlanmış siteyi kullanıyorsan sitenin adresine izin ver, örneğin `OLLAMA_ORIGINS=https://fallenwocky.github.io ollama serve` (kendi kopyan için `https://<kullanıcı>.github.io`). Ollama masaüstü uygulamasında `OLLAMA_ORIGINS` değerini sistem ortam değişkeni olarak ayarla ve uygulamayı yeniden başlat.
3. RUVET.'te *Local model* seç, *Ollama*'yı seç ve model adını `ollama list` çıktısındaki gibi yaz. Adres varsayılan olarak `http://127.0.0.1:11434`.
4. *Context size* (yalnızca Ollama; Ayarlar'da sunucu adresi ve anahtarla birlikte *Advanced* altında): RUVET.'in talimatları uzun, Ollama'nın varsayılan bağlam penceresi ise çoğu ekran kartında küçük ve talimatların başı sessizce kesilir. Uygulama varsayılan olarak 16k token ister; ekran kartında yer varsa 32k seç ya da sunucuda `OLLAMA_CONTEXT_LENGTH` ayarla.

### LM Studio (ya da OpenAI uyumlu başka bir sunucu) ile yerel model

1. LM Studio'da bir model yükle, *Developer* (sunucu) sekmesini aç, *Enable CORS* seçeneğini aç ve sunucuyu başlat.
2. RUVET.'te *Local model* seç, *OpenAI-compatible server*'ı seç, modelin LM Studio'da görünen adını yaz; portu değiştirmediysen adresi `http://127.0.0.1:1234/v1` olarak bırak. Bağlam uzunluğunu modeli LM Studio'da yüklerken ayarla (16k ya da daha fazla).
3. llama.cpp'nin `llama-server`'ı ve `/v1/chat/completions` uç noktası olan diğer sunucular da aynı şekilde çalışır; isteğe bağlı anahtar alanı yalnızca o adrese gönderilir.

Notlar:
- Düz `http` ile yalnızca kendi bilgisayarına bağlanılır; diğer her adres `https` olmalı. Sayfanın güvenlik politikası yalnızca kendi sitesine, `api.anthropic.com` adresine ve her porttan `localhost` ile `127.0.0.1` adreslerine izin verir; bu yüzden yayınlanmış sayfa ağındaki başka bir bilgisayardaki sunucuya erişemez.
- Bazı tarayıcılar, herkese açık bir sitenin kendi bilgisayarınla konuşmasından önce izin ister (Chrome'un *local network access* sorusu); RUVET. sayfası için izin ver. Safari, `https` bir sayfadan düz `http` yerel adreslere erişimi engelleyebilir; o zaman web uygulamasını `npm run serve` ile yerelde çalıştır.
- Akıl yürüten modellerin `<think>` bölümleri gizlenir. Görseller de modele gider; görsel analizi ve render incelemesi görme yeteneği olan bir modelle çalışır (örneğin `qwen2.5vl` ya da `gemma3`), diğerleri hata verir.

**Neden tarayıcı içinde çalışan bir model (WebLLM) değil?** Her tarayıcıya birkaç gigabayt indirir, WebGPU ister, RUVET.'in talimatlarının sığmadığı kısa bir bağlam penceresiyle çalışır ve bu şekilde çalışabilecek kadar küçük modeller rapor biçimine kötü uyar. Ollama ya da LM Studio aynı açık modelleri ekran kartınla, daha uzun bir bağlamla ve tüm uygulamalar için tek bir indirmeyle çalıştırır.

## Claude olmadan prompt denetleme

`bin/ruvet-lint.js` API anahtarı, ağ bağlantısı ve ek kurulum olmadan çalışır (yalnızca Node). Metin dosyasındaki, A1111, Forge ya da ComfyUI'ın yazdığı PNG'deki veya bir RUVET. sonucundaki promptu okur ve her modelin kurallarına, sadelik kurallarına ve Danbooru etiket listesine göre denetler.

```sh
git clone https://github.com/fallenwocky/RUVET && cd RUVET
node bin/ruvet-lint.js --model illustrious,pony outputs/*.png
node bin/ruvet-lint.js --models
```

GitHub Action olarak her bulgu, pull request içinde ilgili dosyanın üzerinde görünür:

```yaml
- uses: actions/checkout@v4
- uses: fallenwocky/RUVET@main
  with:
    model: illustrious,noobai
    files: prompts/**/*.txt renders/*.png
```

### ComfyUI içinde

Aynı denetim bir ComfyUI düğümü olarak da çalışır: *RUVET. Prompt Lint*. API anahtarı, ağ ve ek paket gerekmez.

```sh
cd ComfyUI/custom_nodes
git clone https://github.com/fallenwocky/RUVET
```

Düğümü promptla *CLIP Text Encode* arasına koyun. `positive` ve `negative` çıkışları kodlayıcılara, `report` çıkışı *Preview Any* düğümüne bağlanır. `apply_fixes` açıkken alt çizgi, Danbooru takma adları, açık yazım hataları, tekrar eden etiketler ve `perfect hands` gibi işe yaramayan terimler düzeltilerek aktarılır; karar isteyen bulgular raporda kalır. `stop_on` hata bulunduğunda kuyruğu çizimden önce durdurur.

## Gizlilik

Claude API seçiliyken Ayarlar'daki *Test key* düğmesi anahtarı ve seçili modeli ilk çalıştırmadan önce dener; bu deneme token harcamaz, ücretsizdir. Her çalıştırmadan önce, seçili modelin liste fiyatlarıyla bir gönderimin kabaca ne tutacağı da gösterilir. Yerel model ve çevrimdışı mod ücretsiz olduğu için bu satır onlarda görünmez.

Sohbetler, kütüphane, hafıza ve ayarlar tarayıcında kalır. API anahtarı yalnızca `api.anthropic.com` adresine gönderilir ve yedeklere hiç girmez. Yerel modelde istekler yalnızca senin ayarladığın adrese gider; çevrimdışı mod hiçbir şey göndermez. Ayrıntılar [SECURITY.md](SECURITY.md) içinde.

## Geliştirme ve lisans

Katkı için [CONTRIBUTING.md](CONTRIBUTING.md), değişiklikler için [CHANGELOG.md](CHANGELOG.md). Lisans: [MIT](LICENSE).
