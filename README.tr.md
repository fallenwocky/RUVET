# RUVET.

[English](README.md)

**Anime ve illüstrasyon görsel modelleri için prompt hattı.** Bir resmi anlat, kullandığın görsel modelleri seç; RUVET. her model için o modelin kendi dilinde bir prompt yazar. Sonra promptu denetler, ikinci bir geçişle kontrol edip düzeltir ve render sonuçlarından öğrenir. Claude üzerinde SAPPHIRE Vision Architect v15 prompt sistemini çalıştırır. Görsel üretmez.

<p align="center">
  <img src="screenshots/phone-studio.png" alt="Telefonda bir sonuç: hat adımları, lehçe ve sadelik kontrolleri, eleştirmenin düzelttiği prompt" width="300">
</p>

## Dene

| Elinde ne var | Ne yap | Ücret |
| --- | --- | --- |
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

Karşılığında prompt yazmak için Claude gerekir. Denetleyici ve demo ücretsizdir. Ayrıntılı tablo [README.md](README.md#what-it-does-that-similar-tools-dont) ve [COMPARISON.md](COMPARISON.md) içinde.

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

Web uygulamasında Ayarlar'daki *Test key* düğmesi anahtarı ve seçili modeli ilk çalıştırmadan önce dener; bu deneme token harcamaz, ücretsizdir. Her çalıştırmadan önce, seçili modelin liste fiyatlarıyla bir gönderimin kabaca ne tutacağı da gösterilir.

Sohbetler, kütüphane, hafıza ve ayarlar tarayıcında kalır. API anahtarı yalnızca `api.anthropic.com` adresine gönderilir ve yedeklere hiç girmez. Ayrıntılar [SECURITY.md](SECURITY.md) içinde.

## Geliştirme ve lisans

Katkı için [CONTRIBUTING.md](CONTRIBUTING.md), değişiklikler için [CHANGELOG.md](CHANGELOG.md). Lisans: [MIT](LICENSE).
