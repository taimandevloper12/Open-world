# Sport jihozlari: gantel, shtanga, girya (yangilanish)
Almashtiring: `main.js` (qolgani o'zgarmagan).
- Avval "Sport" animatsiyalari (Gantel, Shtanga bilan o'tirish, Shtanga tortish, Girya) jihozsiz o'ynardi. Endi jihoz chiziladi:
  - **Dumbbell curls** — har qo'lda bittadan gantel.
  - **Barbell back squat** va **Deadlift** — shtanga ikki qo'l o'rtasida (qora va qizil disklar, xrom dasta).
  - **Kettlebell swing** — girya, dastasi qo'llarda, tanasi qo'l yo'nalishi bo'ylab osilib turadi.
- Jihoz har kadr qo'l suyaklariga qarab joylanadi (qo'l o'rtasi va qo'llar yo'nalishi), animatsiya tugasa yashirinadi. Rasm fayl kerak emas.
- Sozlash: `makeGymProps` (main.js) — o'lchamlar metrda (disk radiusi .225, gantel boshi .06 va h.k.).

# Radio (yangilanish)
Almashtiring: `main.js`, `style.css`. Yangi fayl: `music_game.mp3` (25.6 MB → 8.5 MB, mono 32 kbps) — `index.html` yonida tursin.
- Mashinaga o'tirganda radio o'zi chalinadi (silliq ovoz ko'tarilishi), tushganda silliq o'chadi.
- Piyoda yurganda radio tugmasi (o'ng pastda, telefon tugmasi yonida) yoki **M** tugmasi bilan yoqib qo'yish mumkin; mashinaga o'tsangiz ham davom etadi.
- Mashinada tugma/M bilan o'chirsangiz, keyingi safar o'zi chalinmaydi (tugma bilan qayta yoqing).
- Musiqa `<audio>` oqimi bilan o'ynaydi (to'liq xotiraga yuklanmaydi); sahifa yashirilsa to'xtaydi. Ovoz balandligi: `MAXV` (main.js, radio blokida).

# Qat'iy L0 va radius bo'yicha chizish (yangilanish 2)
Almashtiring: `main.js`, `worlds.js`.
- **Sifat endi qat'iy (L0).** Avtomatik pog'onalar (L1–L7) sukutda o'chirilgan; saqlangan eski pog'ona ham tozalanadi. Yoqish: `?adapt=1`.
- **Chizish radiusi qat'iy ~210 m** (oldin 345 m gacha). Radiusdan tashqaridagi shahar bo'laklari umuman chizilmaydi (bo'laklar 90 m dan 64 m ga kichraytirildi — kamera ko'rmagan tomon tezroq tashlanadi). Sozlash: `?view=1` (=300 m) yoki `?view=.5`.
- **Qotish manbai tuzatildi:** har bir bo'lakning chegara sferasi yuklashda oldindan hisoblanadi. Avval kamera yangi bo'lakka birinchi kirganda butun bo'lak uchlari sanalib kadr qotardi.
- Botlar faqat 85 m ichida va kamera ko'rgan tomonda chiziladi/animatsiya qilinadi; mashina 150 m.
- `prewarm` sukutda **o'chiq** (qotish manbai bo'lishi mumkin edi). Yoqish: `?prewarm=1`.
- FPS satri aniqroq: `logika` (o'yin hisobi) va `render` (chizish) ms alohida, chizilayotgan bo'laklar va botlar soni. Eski "cpu" ko'rsatkichi GPU kutishini ham o'z ichiga olardi, shuning uchun chalg'itardi.
- Osmon gumbazi 500 uchli bitta shar: orqa yarmini GPU o'zi kesadi, alohida yuk bermaydi.

# Pintest va tuzatishlar (silliqlik + HD)
Almashtiring: `main.js`, `climb.js`, `worlds.js` (qolgan fayllar o'zgarmagan).

## Tuzatilgan xatolar
- **Tirmashish (klip rejimi): ingichka devor ustida qolib ketish.** 1.45–2.5 m ingichka devorda reja "narigi tomonga oshib tushish" bo'lsa ham, klip rejimi `p.top` bo'yicha devor USTIDA tugatardi (IK rejimi esa to'g'ri tushardi). Endi ikkalasi ham `planFor` qaroriga (`p.end`) amal qiladi.
- **Tirmashish: baland qalin devor ingichka deb hisoblanardi.** Tepasi 1.7 m dan baland to'siqning ichki kataklari faqat tepa yuzadan iborat, shuning uchun qalinlik (`D`) kam chiqardi va personaj devor chetiga tushardi. Endi tepasi T ga yaqin kataklar ham to'siq hisoblanadi.
- **Bot raqsi qotib qolishi:** `Dance (groove)` klipi bo'lmasa animatsiya har kadrda qayta boshlanardi.
- **Xotira sızıntısi:** botlar o'chirilganda klon materiallar, ism plastinkasi teksturasi va suyak teksturasi bo'shatilmasdi (`disposeBot`). O'chirilgan botni kechiktirilgan harakatlar qayta jonlantira olmaydi.
- **Xotira:** barcha GLB yuklangach `THREE.Cache` tozalanadi (xom fayl nusxalari xotirada qolmaydi).
- **Osmon gumbazi** kameradan bir kadr orqada qolardi — endi render oldidan sinxronlanadi.
- `Mover.ahead()` har kadrda massiv yaratardi (GC qotishi) — endi yaratmaydi.

## Silliqlik va HD
- **Sifat zinapoyasi (L0…L7).** Avval ko'rinish masofasi qisqaradi, keyin (faqat muammo GPU da bo'lsa) render aniqligi tushadi, lekin **HD polidan (balandligi 720 piksel) hech qachon pastga emas**. Yaxshilansa teskari tartibda tiklanadi. Tiklangach darrov yana sekinlashsa, o'sha pog'ona 90 s ga bloklanadi (tebranish yo'q). Oxirgi barqaror pog'ona saqlanadi: keyingi safar qotishsiz boshlanadi.
- **CPU/GPU ajratiladi:** kadrning CPU vaqti o'lchanadi. Muammo CPU da bo'lsa aniqlik tushirilmaydi (foydasiz xiralashishning oldi olinadi).
- **Piksel byudjeti:** 4K monitor va katta planshetda piksel soni chegaralanadi (telefonda 2.6 MP, kompyuterda 4.5 MP). Oddiy telefon (873×393, dpr 2.75) to'liq 2× aniqlikda ishlaydi.
- **Noto'g'ri tushirishdan himoya:** sahifaga qaytish, personaj tanlash va birinchi 3 s dagi qotishlar FPS o'rtachasiga kirmaydi.
- **Bot chaqirilganda qotish yo'q:** o'yin boshlangach boshqa personajlar bo'sh paytda bittadan tayyorlanadi (model, tekstura GPU ga, shader). Xotirasi <4 GB bo'lsa o'chiq. O'chirish: `?prewarm=0`.
- Anizotropik filtr: telefonda 4×, kompyuterda 8× (yo'l va devorlar qiya burchakda aniqroq).
- FPS satrida endi render o'lchami, pog'ona (L), ko'rinish % va CPU ms ko'rinadi.
- Qo'shimcha parametrlar: `?pr=1.5` (maks. piksel nisbati), `?aa=0` (antialias o'chiq), `?prewarm=0`.

## Qanday sinaldi
- `climb.js`: 240 holat (IK va klip rejimida, 10 balandlik × 6 qalinlik × 4 sozlama) — NaN yo'q, ikki xato topildi va tuzatildi, endi hammasi o'tadi.
- `worlds.js`: yer balandligi, to'qnashuv, buta/skameyka, daraxt, skameyka aniqlash.
- `ui.js` + `style.css`: haqiqiy brauzerda (halqa menyu, telefon, chat, qo'ng'iroq) — xatosiz.
- Sifat zinapoyasi: 6 xil qurilma modelida simulyatsiya.
- **Sinalmagan:** 3D sahnaning o'zi (three.js va GLB fayllari bu muhitda yo'q edi), shuning uchun haqiqiy FPS raqamlari sizning telefoningizda o'lchanishi kerak (F12 emas — ekran o'ng yuqorisidagi FPS satriga qarang).

# Emoji o'rniga ikonlar (yangilanish)
Yangi fayl: `icons.js`. Almashtiring: `index.html`, `ui.js`, `main.js`, `style.css`, `worlds.js` (qolganlari o'zgarmadi).
- Interfeysdagi barcha emojilar SVG ikonlarga almashtirildi: tugmalar, halqa menyu (10 toifa, 80+ harakat), telefon, personaj tanlash, yuklash ekrani, "telefonni yotqizing" xabari.
- Ikonlar matn rangi va o'lchamiga moslashadi (CSS: `.ic`), tashqi kutubxona va internet kerak emas.
- Yangi ikon qo'shish: `icons.js` dagi `ICONS` ga bitta qator (`'nom': '<path d="…"/>'`), keyin `main.js` da `icon: 'nom'` deb yozing. Nom topilmasa, yozilgan matn o'zi ko'rinadi.
- Ikonlar: `CHAR_DEFS`, `CONTACTS`, `STRIKES` va `CATS` (main.js) ichidagi `icon` maydonlarida.
- Tuzatildi: "Xursandlik" harakati ikoni eskida `??` bo'lib qolgan edi.
- Kontaktlar va botlar endi personajlarning o'zi: **Taiman, Martin, Leda, Alia** (ro'yxat `CHAR_DEFS` dan olinadi). Bot chaqirilsa o'z personajining modeli bilan keladi (rang o'zgartirilmaydi), ismi tepasida yoziladi. Hozir o'ynayotgan personaj kontaktda "o'zingiz" deb ko'rinadi. Eski Aziz, Nigora, Jasur, Sardor_77, Dilnoza, Behruz olib tashlandi.

# San Francisco — personaj tanlash (yangilanish)
`main.js` va `style.css` ni almashtiring (qolgan fayllar o'zgarmadi).
- Tanlash oynasida model yo'q, faqat **rasm va ism**. Kartaga bosilsa personaj tanlanadi (klaviaturada 1–4, Esc — yopish).
- Rasmlarni `index.html` yonidagi papkaga qo'ying: `Taiman.png`, `martin.png`, `girl.png`, `girl2.png` (png, jpg, jpeg yoki webp). Rasm topilmasa ikon ko'rinadi.
- Tanlanmagan personajning modeli faqat tanlanganda quriladi (yuklash tezroq).
- O'yin vaqtida chap yuqoridagi foydalanuvchi ikonli tugma shu oynani ochadi (o'yin to'xtab turadi).

# San Francisco — yangilanish

Fayllarni eski papkaga ustiga nusxalang (San-Fransisko .glb va personaj fayllari joyida qolsin), keyin `start.bat` / `start.sh`.
Yangi fayllar: `climb.js`, `rig.js`, `ui.js` (index.html ularni ulaydi).

## Tuzatilganlar
- Yashil maydonda choʻkish: yashil maydon (Border) yer xaritasiga kirmagan edi, oyoq 0.27 m ichkarida qolardi. Endi oʻt materiali yer sanaladi. Lombard koʻchasidagi butalar ham endi yer emas, toʻsiq.
- Toʻsiqlardan oʻtib ketish: buta, skameyka, past devor, chekka tosh, 5 m dan past doʻkonlar endi toʻsiq.

## Tirmashish (avtomatik, toʻsiqqa qarab yurilsa)
- < 0.5 m: oddiy qadam
- 0.5–1.45 m: sakrab oshish (ingichka) yoki tizza bilan chiqish (keng)
- 1.45–2.5 m: sakrab chekkasidan ushlaydi, oyoqlari devorga tiralib tortilib chiqadi
- > 2.5 m: oʻtib boʻlmaydi
Modelda tirmashish animatsiyasi yoʻq, shuning uchun qoʻl va oyoq suyaklari (IK) toʻsiq chekkasiga qoʻyiladi.

## Haqiqiy tirmashish animatsiyalari
- Animatsiyalar (133 ta) personaj fayllarining ichidan olinadi (`Taiman.glb`, `martin.glb`, `girl.glb`, `girl2.glb`). `The_Adventurer_1.glb` va `model.glb` endi KERAK EMAS — o'chirib tashlasangiz bo'ladi.
- Tirmashish endi IK emas, haqiqiy klip bilan: 0.5–1.45 m — `Vault over obstacle` (ingichka bo'lsa oshib tushadi, keng bo'lsa ustiga chiqadi); 1.45–2.5 m — sakrab chekkani ushlaydi va `Climb up ledge` bilan tortilib chiqadi (juda baland bo'lsa avval sakraydi). Ildiz klip bo'yicha o'lchangan qo'l balandligiga moslab siljitiladi.
- Klip topilmasa — eski IK usuli ishlaydi (zaxira). Botlar ham shuni ishlatadi.
- Baland joydan sakrab tushsangiz: `Jump land`, juda baland bo'lsa yugurib kelayotganda `Forward roll`.
- Halqa menyuda yangi: Sport (10 ta), Harakat ichida Yashirinish, Pistirma, Yerga tushish.
- `Ledge hang`, `Climb ladder up/down`, `Climb out of water`, `Swim`, `Tread water` klipi bor, lekin dunyoda narvon/suv yo'qligi uchun hozircha ishlatilmaydi.
- Masshtab: climb.js dagi `LH` jadvali tos balandligi 0.9417 bo'lgan tana uchun; har bir personaj uchun Hips balandligi / 0.9417 bilan masshtablanadi.

## Interfeys
- Zarba tugmasi (chaqmoq ikoni), bir bosish: keyingi zarba (Mushtlash → Kombo → Past zarba → Tepish → Aylanma tepish). Tugma ostida keyingi zarba nomi yoziladi.
- Zarba tugmasini bosib turish: halqa menyu (10 toifa, 80+ animatsiya: qoʻllar, ish, hissiyot, raqs, jang, qurol, harakat, dam olish, zarba yeyish). Barmoqni surib qoʻyib yuborsangiz ham, bosib tanlasangiz ham boʻladi.
- Telefon tugmasi, bir bosish: telefon qilish holati. Qoʻsh bosish: telefon ekrani (qahramon qoʻlida telefon bilan chapda). Kontakt tanlab qo'ng'iroq tugmasi bosilsa bot/oʻyinchi yoningizga keladi, xabar tugmasi bilan xabar yoziladi ("kel", "qayerdasan?", "raqs", "ket" ...).
- Mashina tugmasi (avtomobil ikoni) mashina yaqinida chiqadi: oʻtirish / tushish. Chap tayoqcha: gaz, tormoz, burilish.
- Klaviatura: Space/J zarba, R menyu, P telefon, T telefon qilish, E mashina, Esc yopish.

## Yangi: skameykaga o'tirish
- Bog' va ko'chadagi skameyka yoniga borsangiz o'tirish tugmasi (kreslo ikoni) chiqadi (klaviatura: F). Bosilsa qahramon skameykaga o'tiradi.
- Suyanchiqli skameykada suyanchiq orqada qoladi; suyanchiqsiz skameykada siz turgan tomonga qarab o'tirasiz.
- Turish: tik turgan odam ikonli tugma / F / chap tayoqchani surish.
- Agar o'tirganda tos o'rindiqdan balandroq/pastroq tursa: main.js dagi `SEAT_CHAIR_H` (0.45) ni o'zgartiring.

## Yangi: personaj tanlash sahnasi (karusel)
- **O'YNASH** bosilgach alohida sahna ochiladi: barcha personajlar (**Taiman** `Taiman.glb`, **Martin** `martin.glb`, **Leda** `girl.glb`, **Alia** `girl2.glb`) aylana platformada yonma-yon turadi. Oldingi personaj kattaroq, ostidagi maydoni yashil yonadi va qo'l silkitadi.
- Aylantirish: barmoq/sichqoncha bilan surish, ‹ › tugmalari yoki ← → (A/D). Personajga bossangiz u oldinga chiqadi. **TANLASH** (yoki Enter/Space) — o'yinga kirish.
- **Shahar personaj tanlanguncha chizilmaydi va yangilanmaydi** — tanlash sahnasi faqat personajlarni chizadi, shuning uchun qotmaydi. Personajlar, ularning shaderlari va teksturalari yuklash ekrani ostida oldindan tayyorlanadi ("Personajlar tayyorlanmoqda… 2/4"), O'YNASH tugmasi shundan keyin chiqadi.
- Tayyorlash paytida har bir personaj alohida chiziladi: ekranda "Sahna tayyorlanmoqda… Martin (2/4)" ko'rinadi, konsolda (F12) `[warm] martin 340 ms`. Qaysidir personaj juda sekin bo'lsa (modeli og'ir) shu yerdan bilinadi. 10 s dan oshsa qolganlari o'tkazib yuboriladi, 20 s dan keyin O'YNASH baribir chiqadi. Butunlay o'chirish: `http://localhost:8000/?nowarm=1`.
- O'yin ichida chap yuqoridagi foydalanuvchi ikonli tugma shu sahnani qayta ochadi (o'yin to'xtab turadi; yopish tugmasi / Esc — o'zgartirmasdan qaytish). O'tirgan, mashinada yoki tirmashayotganda ochilmaydi.
- Faqat shu 4 ta personaj bor. Fayli topilmagan personaj karuselda ko'rinmaydi (hammasi yo'q bo'lsa — xato xabari). Kamida bitta faylning ichida animatsiyalar bo'lishi shart; suyak nomlari (Hips, Spine, LeftArm ...) hammasida bir xil bo'lsin. Ro'yxat: main.js dagi `CHAR_DEFS`.
- Tanlov saqlanadi, keyingi safar karusel oxirgi tanlangan personajda ochiladi. Yangi personaj qo'shish: `CHAR_DEFS` ga bitta qator qo'shing — karuselga o'zi joylashadi.

## Yuklash (tezlashtirilgan va aniq xabarli)
- Shahar, mashina va 4 ta personaj **bir vaqtda** yuklanadi. Yuklash ekranida har bir fayl uchun foiz (yoki MB) va muvaffaqiyat / xato belgisi ko'rinadi.
- **Draco / Meshopt** bilan siqilgan GLB lar ham ochiladi (avval bunday fayllar jimgina yuklanmay qolardi).
- Fayl nomi katta-kichik harfga qaramaydi (`Taiman.glb` ≈ `taiman.glb`). Tarmoq xatosida 1 marta qayta uriniladi.
- Yuklanmagan fayl sababi ekranda yoziladi (404, parse xatosi ...). Bir nechtasi yuklansa ham o'yin boshlanadi, yuklanganlari karuselda chiqadi. Hammasi yuklanmasa — **QAYTA URINISH** tugmasi.
- Sahifani to'g'ridan-to'g'ri fayl sifatida (`file://`) ochmang — brauzer GLB ni bloklaydi. `start.bat` / `start.sh` orqali `http://localhost:8000` da oching.
- Personaj teksturalari kompyuterda 2048, telefonda 1024 pikseldan oshmaydi (xotira kam, tezroq).

## Mashina
`mashina.glb` faylini shu papkaga qoʻying (yuklangan fayllar orasida yoʻq edi, shuning uchun hozircha oddiy qizil mashina chiqadi). Agar mashina orqasi bilan yursa: `http://localhost:8000/?carflip=1`

## Eslatma
"Oʻyinchilar" oʻyin ichidagi botlar (haqiqiy onlayn oʻyinchilar uchun server kerak).

# Uchburchak byudjeti (qotish tuzatildi)
Almashtiring: `main.js`, `worlds.js`.
- Sabab: telefonda kadrda ~487k uchburchak chizilardi (render ~148 ms, 6 fps). GPU juda og'ir edi, `logika` esa 10 ms edi.
- Endi kadrda chiziladigan uchburchaklar soni **chegaralanadi** (telefonda 170k dan boshlanadi). Kameraga eng yaqin bo'laklar birinchi chiziladi, byudjet tugagach uzoqlari chizilmaydi, tuman o'sha chegaragacha yaqinlashadi (chekka sezilmaydi).
- Byudjet FPS ga qarab o'zi moslanadi: FPS < 40 bo'lsa kamayadi (eng kami 45k), ~4 s barqaror > 55 bo'lsa sekin oshadi.
- FPS satrida: `487k/170k` = chizilayotgan uchburchaklar / joriy byudjet.
- Sozlash: `?tri=120000` — qat'iy byudjet (moslashuvsiz). Qo'shimcha: `?fs=1` (orqa yuzlar o'chadi), `?tile=128` (bo'laklar kattaroq).

# Botlar o'yin boshidan shaharda yuradi (qotish tuzatildi)
Almashtiring: `main.js`.
- Sabab: bot chaqirilganda yangi bot yaratilardi (model nusxasi, materiallar, tekstura GPU ga, shader) — shu paytda FPS tushardi.
- Endi o'yin boshlangach boshqa personajlar bo'sh paytda, **bittadan (1.5 s oralig'ida)** yaratiladi va shaharda sayr qilib yuradi (tekstura GPU ga oldindan yuklanadi).
- Telefon/chaqiruv: bot yangi yaratilmaydi, yuribdigan bot yoningizga keladi. "Ket" desangiz, o'chirilmaydi — yana shaharda sayr qiladi.
- Siz uzoqlashsangiz (140 m dan ortiq) bot ko'rinmaganda yaqinroqqa ko'chadi. Qahramonni almashtirsangiz, yangi qahramonning nusxasi bot bo'lib qolmaydi.
- Botlar soni: telefonda 3 gacha, kompyuterda 5 gacha (MAXB).

# CPU byudjeti: ko'rinmagan botlar va xarita chizilmaydi, CPU doim bo'sh joyga ega
Almashtiring: `main.js` (+ `worlds.js` avvalgi byudjetli versiyada).
- Kamera qaramagan tomondagi **shahar bo'laklari** va **botlar** chizilmaydi (bo'laklar frustum bo'yicha, uchburchak byudjeti faqat ko'rinadiganlarga sarflanadi).
- **Botlar uchun CPU byudjeti** (`BOT_MS`: telefonda 3 ms, kompyuterda 4 ms): eng yaqin bot har kadr yangilanadi, qolganlari byudjet tugasa keyingi kadrga qoladi. Ko'rinmagan botlar har 4–8 kadrda hisoblanadi.
- Ko'rinadigan botlar soni `botCap` dan oshmaydi (eng yaqinlari chiziladi). Bir joyda 4 ta bot ko'rinsa, yaqinlari silliq, uzoqlari siyrak animatsiya qilinadi.
- Avtomatik moslashuv: bot CPU vaqti byudjetning 80% idan oshsa animatsiya siyraklashadi, so'ng botCap kamayadi; bo'sh bo'lsa asta tiklanadi.
- Yo'l qidirish (A*) kadrda 4 ms dan oshmaydi (avval 10 ms).
- FPS satrida: `bot ko'rinadigan/botCap  bot-CPU ms`.
