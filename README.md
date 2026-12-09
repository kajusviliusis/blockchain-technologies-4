# Decentralizuota prekyvietė

## Projekto aprašymas

Išmanioji sutartis valdo prekės pirkimo, pristatymo ir atsiskaitymo procesą. Ji laikinai saugo pirkėjo lėšas (angl. *escrow*). Pardavėjas gali jas atsiimti tik pirkėjui patvirtinus prekės gavimą. Iki pardavėjo patvirtinimo pirkėjas gali atšaukti užsakymą ir susigrąžinti lėšas.

## Dalyviai

| Dalyvis | Teisės ir atsakomybės |
| --- | --- |
| Pardavėjas | Nustato prekę ir kainą diegdamas sutartį, patvirtina užsakymą, paskiria kurjerį ir atsiima mokėjimą. |
| Pirkėjas | Perka prekę, atšaukia nepatvirtintą užsakymą ir atsiima grąžinamas lėšas arba patvirtina prekės gavimą. |
| Kurjeris | Patvirtina prekės pristatymą. |

Pardavėjas negali pirkti savo prekės. Visų trijų dalyvių adresai turi skirtis, o kurjerio adresas negali būti nulinis.

## Užsakymo eiga

| Būsena | Funkcija | Rezultatas |
| --- | --- | --- |
| `Available` | `constructor` | Nustatoma prekė ir kaina. |
| `Purchased` | `purchase()` | Pirkėjas sumoka tikslią kainą. |
| `Confirmed` | `confirmOrder(courier)` | Pardavėjas paskiria kurjerį ir patvirtina užsakymą. |
| `Delivered` | `confirmDelivery()` | Kurjeris patvirtina pristatymą. |
| `Completed` | `confirmReceipt()` | Lėšos priskiriamos pardavėjui. |
| `Cancelled` | `cancelOrder()` | Lėšos priskiriamos pirkėjui. |

Sutartis tikrina dalyvių teises, užsakymo būseną ir įvesties duomenis. Svarbūs būsenos pokyčiai registruojami sutarties įvykiais (angl. events). `Completed` ir `Cancelled` yra galutinės būsenos.

## Sekų diagrama

```mermaid
sequenceDiagram
    actor B as Pirkėjas
    participant M as Sutartis
    actor S as Pardavėjas
    actor C as Kurjeris

    S->>M: Diegimas (prekė, kaina)
    B->>M: purchase() + ETH

    alt Užsakymas vykdomas
        S->>M: confirmOrder(courier)
        C->>M: confirmDelivery()
        B->>M: confirmReceipt()
        S->>M: withdraw()
        M-->>S: ETH
    else Atšaukimas iki patvirtinimo
        B->>M: cancelOrder()
        B->>M: withdraw()
        M-->>B: ETH
    end
```

Pateikti du alternatyvūs scenarijai: sėkmingas užsakymas ir jo atšaukimas iki pardavėjo patvirtinimo. Abiem atvejais lėšos pervedamos tik iškvietus `withdraw()`.

## Lėšų valdymas

- `order.escrowedAmount` – užsakymui rezervuotos lėšos wei vienetais.
- `credits` – kiekvienai paskyrai priklausančios atsiimamos lėšos.
- `withdraw()` – dalyviui priklausančių lėšų atsiėmimas.

Taikomas *Checks-Effects-Interactions* principas: patikrinama suma, kreditas nustatomas į nulį ir tik tada pervedamas ETH. Taip išvengiama pakartotinio tų pačių lėšų atsiėmimo. Nepavykus pervedimui, transakcijos atlikti būsenos pakeitimai atšaukiami.

## Naudojamos technologijos

| Technologija | Paskirtis |
| --- | --- |
| Solidity | Išmanioji sutartis |
| Hardhat | Vietinis Ethereum tinklas |
| ethers.js | Sąveika su išmaniąja sutartimi |
| React, TypeScript, SCSS | Vartotojo sąsaja |
| Vite | Sąsajos kūrimas ir paleidimas |
| Node.js | Skriptai ir automatiniai testai |
| MetaMask | Piniginė ir transakcijų pasirašymas |

## Projekto paleidimas

Visas komandas vykdykite projekto šakniniame aplanke. Naudota Node.js 25.8.1 versija.

**1. Vietinio tinklo paleidimas**

```bash
npm ci
npm run node
```

**2. Sutarties diegimas (kitame terminale)**

```bash
npm run deploy
```

Sukuriama nauja sutartis su preke „Mechaninė klaviatūra“, kurios kaina – 1 ETH.

**3. MetaMask konfigūracija**

| Parametras | Reikšmė |
| --- | --- |
| Tinklo pavadinimas | Hardhat Local |
| RPC adresas | http://127.0.0.1:8545 |
| Tinklo ID | 31337 |
| Valiuta | ETH |

Importuokite vietinio „Hardhat“ mazgo terminale pateiktas bandomąsias paskyras į „MetaMask“. Šių paskyrų nenaudokite tikroms lėšoms.

Demonstracijai naudojamos paskyros:

| Hardhat paskyra | Vaidmuo |
| --- | --- |
| 0 | Pardavėjas |
| 1 | Pirkėjas |
| 2 | Kurjeris |
| 3 | Pašalinė paskyra testams |

Pirkėjo ir kurjerio vaidmenys priskiriami vykdant užsakymą.

**4. Vartotojo sąsajos paleidimas**

Kitame terminale:

```bash
npm run dev
```

Sąsaja pasiekiama adresu `http://127.0.0.1:5173`. Naujam pirkimo scenarijui pradėti pakanka dar kartą įdiegti sutartį (`npm run deploy`) ir spustelėti „Atnaujinti duomenis“. Perkrovus „Hardhat“ mazgą, sutartį taip pat reikia įdiegti iš naujo.

Iš naujo paleidus „Hardhat“ mazgą, „MetaMask“ gali naudoti pasenusį paskyros `nonce`. Gavus klaidą „Nonce too high“, reikia vietiniame tinkle išvalyti atitinkamos bandomosios paskyros transakcijų istoriją („Delete activity and nonce data“).

## Vartotojo sąsaja

| Sąsajos veiksmas | Sutarties funkcija |
| --- | --- |
| Pirkti už rodomą kainą | `purchase()` |
| Patvirtinti užsakymą (įvedus kurjerį) | `confirmOrder()` |
| Patvirtinti pristatymą | `confirmDelivery()` |
| Patvirtinti gavimą | `confirmReceipt()` |
| Atšaukti užsakymą | `cancelOrder()` |
| Atsiimti rodomą ETH sumą | `withdraw()` |

Mygtukas „Atnaujinti duomenis“ iš naujo įkelia diegimo konfigūraciją ir nuskaito sutarties duomenis bei balansus, nesiųsdamas transakcijos.

### Ekrano nuotraukos

Prieš pirkimą

![Prekė ir galimas pirkimas](docs/screenshots/available.png)

Užsakymo patvirtinimas ir kurjerio paskyrimas

![Apmokėtas užsakymas ir kurjerio įvedimas](docs/screenshots/purchased.png)

Netinkamo kurjerio adreso klaida

![Netinkamo kurjerio adreso klaida](docs/screenshots/invalid-courier.png)

Užbaigtas užsakymas

![Užbaigtas užsakymas ir pardavėjo kreditas](docs/screenshots/completed.png)

Atšauktas užsakymas ir pirkėjo kreditas

![Atšauktas užsakymas ir pirkėjo kreditas](docs/screenshots/cancelled.png)

## Testavimas

Veikiant vietiniam tinklui vykdoma komanda:

```bash
npm test
```

Kiekvienam testui įdiegiama atskira sutartis. Tikrinami sėkmingo pirkimo ir atšaukimo scenarijai, mokėjimo sumos, dalyvių teisės, įvesties duomenys, veiksmų eiliškumas ir pakartotiniai veiksmai.

**Rezultatas:** visi 22 automatiniai testai įvykdyti sėkmingai.

Rankiniu būdu patikrintos sąsajos būsenos prieš pirkimą, po pirkimo ir užbaigus užsakymą; jos užfiksuotos ekrano nuotraukose.

## Transakcijų ir gas sąnaudų analizė

Eksperimentas atliktas naudojant v0.2 versiją vietiniame „Hardhat“ tinkle (ID 31337). Įdiegta nauja sutartis ir atliktas visas sėkmingo pirkimo scenarijus, kai prekės kaina yra 1 ETH.

Eksperimentui pakartoti paleidžiamas vietinis tinklas (`npm run node`) ir kitame terminale vykdoma komanda `npm run gas-analysis`.

| Sutarties funkcija | Keičiami duomenys                                                | Sunaudotas gas (`gasUsed`) |
| ------------------ | ---------------------------------------------------------------- | -------------------------- |
| `purchase()`       | Pirkėjas, rezervuota suma, užsakymo būsena ir sutarties balansas | 89 679                     |
| `confirmOrder()`   | Kurjeris ir užsakymo būsena                                      | 31 031                     |
| `withdraw()`       | Pardavėjo kreditas, sutarties ir pardavėjo balansai              | 30 325                     |

Pirkimas sunaudojo daugiausia gas, nes į sutarties saugyklą įrašomi nauji užsakymo duomenys. Patvirtinant užsakymą keičiama mažiau duomenų. Atsiimant lėšas kreditas nustatomas į nulį ir pervedamas ETH. Kredito nunulinimas gali sumažinti galutines gas sąnaudas.

Pirkimo transakcijos mokestis apskaičiuojamas pagal formulę `gasUsed × effectiveGasPrice`, kai vieno gas vieneto kaina yra 441 153 602 wei:

`89 679 × 441 153 602 = 39 562 213 873 758 wei ≈ 0,00003956 ETH`

Šis mokestis mokamas papildomai prie 1 ETH prekės kainos.

Naudojant `eth_call` ir funkciją `price()` nuskaityta prekės kaina – 1 ETH. Skirtingai nuo `purchase()`, šis kvietimas nekeičia blokų grandinės būsenos ir nesukuria transakcijos, todėl vartotojas nemoka transakcijos mokesčio, nors mazgas vykdo skaičiavimus.

## Apribojimai

Sutartis skirta vienai prekei ir vienam užsakymui. Ji negali savarankiškai patikrinti fizinio pristatymo ar prekės kokybės. Ginčų sprendimas ir terminai nenumatyti. Jei po pardavėjo patvirtinimo kurjeris arba pirkėjas neatlieka savo veiksmo, lėšos gali likti užrakintos neribotam laikui.

## DI naudojimas

- „ChatGPT“ naudotas įgyvendinimo planui rengti ir kodui peržiūrėti.
- „Codex“ naudotas testams, UI kodui ir dokumentacijai rengti bei tobulinti.

## v0.3 – DI patobulinimai

Pasitelkus „Codex“ (GPT-6), atlikta v0.2 kodo peržiūra dviem kryptimis: išmaniosios sutarties saugumo bei testų aprėpties ir vartotojo sąsajos patikimumo. DI buvo prašoma nustatyti trūkumus, pasiūlyti patobulinimus ir juos patikrinti.

### Įgyvendinti patobulinimai

- Pridėti nepavykusio ETH pervedimo ir reentrancy apsaugos testai, naudojant pagalbinę `WithdrawalReceiver.sol` sutartį.
- Pridėti keturi konstruktoriaus parametrų ir neleistinų veiksmų testai.
- Naujos sutarties duomenys nuskaitomi neperkraunant puslapio.
- Pašalinti vartotojo sąsajoje nenaudojami klaidų vertimai.

DI pasiūlyta įvykių istorija neįgyvendinta, nes sutartis skirta vienam užsakymui, kurio eiga jau vaizduojama sąsajoje.

### Versijų palyginimas

| Rodiklis                             | v0.2                | v0.3                |
| ------------------------------------ | ------------------- | ------------------- |
| Sėkmingi automatiniai testai         | 16/16               | 22/22               |
| Reentrancy apsaugos testas           | Nėra                | Yra                 |
| Nepavykusio ETH pervedimo testas     | Nėra                | Yra                 |
| Naujos sutarties duomenų nuskaitymas | Perkraunant puslapį | Atnaujinimo mygtuku |

Abi versijos testuotos vienodomis sąlygomis vietiniame „Hardhat“ tinkle. Kiekvienam testui įdiegiama atskira sutartis. Testai pakartojami vykdant `npm test`.

**Išvada:** padidinta testų aprėptis, patikrintos esamos sutarties saugumo savybės ir supaprastintas duomenų atnaujinimas. Sutarties verslo logika ir sąsajos dizainas nepakeisti.
