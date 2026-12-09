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

Sutartis tikrina dalyvių teises, užsakymo būseną ir įvesties duomenis. Svarbūs veiksmai registruojami transakcijų įvykių žurnaluose. `Completed` ir `Cancelled` yra galutinės būsenos.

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
- `credits` – suma, kurią konkretus dalyvis gali atsiimti.
- `withdraw()` – perveda dalyviui priklausančias lėšas, nekeisdama užsakymo būsenos.

Taikomas *Checks-Effects-Interactions* principas: pirmiausia patikrinama suma, tada kreditas nustatomas į nulį ir tik tuomet pervedami ETH. Taip neleidžiama pakartotinai atsiimti tų pačių lėšų. Nepavykus pervedimui, būsenos pakeitimai atšaukiami.

## Naudojamos technologijos

| Technologija | Versija ir paskirtis |
| --- | --- |
| Node.js | 25.8.1 – skriptams ir testams |
| npm | 11.11.0 – priklausomybėms valdyti |
| Solidity / solc | 0.8.30 – sutarties programavimui ir kompiliavimui |
| Hardhat | 3.21.2 – vietiniam Ethereum tinklui |
| ethers.js | 6.15.0 – sąveikai su sutartimi |
| React / React DOM | 18.3.1 – naudotojo sąsajai |
| TypeScript | 5.9.3 – sąsajos tipams tikrinti |
| Vite / Sass | 7.3.8 / 1.109.0 – sąsajai paleisti, kurti ir stiliams kompiliuoti |
| JavaScript | ES moduliai (`.mjs`), `node:test` ir `node:assert/strict` |

## Projekto paleidimas

Pirmame terminale:

```bash
npm ci
npm run node
```

Antrame terminale:

```bash
npm run deploy
```

Sutartis sukompiliuojama ir įdiegiama nurodant prekę „Mechaninė klaviatūra“, kurios kaina – 1 ETH. RPC adresas – `http://127.0.0.1:8545`, grandinės identifikatorius (chain ID) – `31337`.

| Hardhat paskyra | Vaidmuo |
| --- | --- |
| 0 | Pardavėjas |
| 1 | Pirkėjas |
| 2 | Kurjeris |
| 3 | Pašalinė paskyra testams |

Faile `deployment.json` išsaugomas sutarties adresas, tinklo identifikatorius ir ABI (sutarties sąsajos aprašas). Failas neįtraukiamas į Git.

Norint pradėti nuo pradinės būsenos, reikia dar kartą vykdyti `npm run deploy`. Iš naujo paleidus Hardhat tinklą, ankstesnė jo būsena neišsaugoma.

Trečiame terminale, projekto šakniniame aplanke, paleidžiama sąsaja:

```bash
npm run dev
```

Ji pasiekiama adresu `http://127.0.0.1:5173`. „MetaMask“ turi būti prijungta prie vietinio tinklo, kurio chain ID yra `31337`. `frontend/public/deployment.json` sugeneruojamas kartu su šakniniame aplanke esančiu failu. Po naujo diegimo reikia perkrauti puslapį.

## Naudotojo sąsaja

Darbalaukio ekrane užsakymo informacija ir galimi veiksmai rodomi greta, o telefone – vienas po kitu. Eigos juosta remiasi sutarties būsena; atšauktas užsakymas rodomas atskirai. Sutrumpintus piniginės ir sutarties adresus galima išskleisti, kad būtų matomas visas adresas. Transakcijos būsena rodoma tik vykstant veiksmui arba po jo.

## Testavimas

Veikiant vietiniam tinklui, antrame terminale vykdoma komanda:

```bash
npm test
```

Kiekvienam testui įdiegiama atskira sutartis. Testai apima sėkmingą užsakymą ir grąžinimą, netinkamus mokėjimus bei adresus, dalyvių teises ir pakartotinių veiksmų atmetimą. **Rezultatas:** visi 16 automatinių testų įvykdyti sėkmingai.

Iš naujo paleidus „Hardhat“ mazgą, „MetaMask“ gali naudoti pasenusį paskyros `nonce`. Gavus klaidą „Nonce too high“, reikia vietiniame tinkle išvalyti atitinkamos bandomosios paskyros transakcijų istoriją („Delete activity and nonce data“).

## Transakcijų ir gas sąnaudų analizė

Eksperimentas atliktas naudojant v0.2 versiją vietiniame „Hardhat“ tinkle (ID 31337). Įdiegta nauja sutartis ir atliktas visas sėkmingo pirkimo scenarijus, kai prekės kaina yra 1 ETH.

Eksperimentui pakartoti paleidžiamas vietinis tinklas (`npm run node`) ir kitame terminale vykdoma komanda `npm run gas-analysis`.

| Sutarties funkcija | Keičiami duomenys                                                | Sunaudotas gas (`gasUsed`) |
| ------------------ | ---------------------------------------------------------------- | -------------------------- |
| `purchase()`       | Pirkėjas, rezervuota suma, užsakymo būsena ir sutarties balansas | 89 679                     |
| `confirmOrder()`   | Kurjeris ir užsakymo būsena                                      | 31 031                     |
| `withdraw()`       | Pardavėjo kreditas, sutarties ir pardavėjo balansai              | 30 325                     |

Pirkimas sunaudojo daugiausia gas, nes į sutarties saugyklą įrašomi keli nauji užsakymo duomenys. Užsakymo patvirtinimo metu keičiama mažiau duomenų. Atsiimant lėšas išvalomas pardavėjo kreditas, už kurio išvalymą gali būti taikomas dalinis gas grąžinimas, ir pervedamas ETH.

Pirkimo transakcijos mokestis apskaičiuojamas pagal formulę `gasUsed × effectiveGasPrice`, kai vieno gas vieneto kaina yra 441 153 602 wei:

`89 679 × 441 153 602 = 39 562 213 873 758 wei ≈ 0,00003956 ETH`

Šis mokestis mokamas papildomai prie 1 ETH prekės kainos.

Naudojant `eth_call` ir funkciją `price()` nuskaityta prekės kaina – 1 ETH. Skirtingai nuo `purchase()`, šis kvietimas nekeičia blokų grandinės būsenos ir nesukuria transakcijos, todėl vartotojas nemoka transakcijos mokesčio, nors mazgas vykdo skaičiavimus.

## Apribojimai

Sutartis skirta vienai prekei ir vienam užsakymui. Ji negali savarankiškai patikrinti fizinio pristatymo ar prekės kokybės. Ginčų sprendimas ir terminai nenumatyti. Jei po pardavėjo patvirtinimo kurjeris arba pirkėjas neatlieka savo veiksmo, lėšos gali likti užrakintos neribotam laikui.

## DI naudojimas

- „ChatGPT“ naudotas įgyvendinimo planui rengti ir kodui peržiūrėti.
- „Codex“ naudotas testams ir dokumentacijai rengti bei tobulinti.
