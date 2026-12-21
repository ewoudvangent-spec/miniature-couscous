# CousMetrics

*Elke beweging in kaart.*

CousMetrics is een offline webapp voor bewegingsonderwijs, gemaakt voor telefoon en tablet in portretmodus. De app kan als PWA worden geïnstalleerd en werkt daarna zonder internet. Gegevens blijven lokaal in de browser van het apparaat.

## Offline gebruiken op telefoon of tablet

1. Open de app eenmalig via een statische webserver of host in de browser van je telefoon of tablet. Service workers werken via HTTPS of localhost.
2. Kies in de browser **App installeren** of **Toevoegen aan beginscherm**.
3. Open CousMetrics daarna via het pictogram op je beginscherm. De app werkt offline.

Er is geen computer of internetverbinding nodig na de eerste installatie. Gegevens worden lokaal opgeslagen in IndexedDB onder de naam `cousmetrics-offline`. Er is geen automatische synchronisatie tussen apparaten; gebruik CSV-export voor back-up of overdracht.

## Lokale ontwikkeling

Vereiste voor de ontwikkelserver: Node.js 20 of nieuwer. Er zijn geen externe packages nodig.

```bash
npm start
```

Open `http://127.0.0.1:3000`. De server serveert de PWA-bestanden uit `public/`. De offline app gebruikt IndexedDB en niet de serverdatabase.

Tests draaien met:

```bash
npm test
```

## Functies

- Startscherm met groepen, **Nieuwe groep importeren** en **Instellingen**.
- Bij elke groep aparte knoppen **Beoordelen** en **Verwijderen**.
- **Groepsrapport** als lijndiagram met leerlingenscores en klasgemiddelde, met keuze tussen totaalbewegingsniveau en één leerlijn.
- **Leerlingenrapport** met scores per periode en gemiddelden.
- **Instellingen** voor kader, feature flags en niveaubeschrijvingen, plus herstellen van de laatste wijziging.
- Portraitoptimalisatie met één kolom, grote knoppen en een schaalbaar lijndiagram.

## Structuur van de offline app

- `public/index.html`: app-shell en PWA-koppelingen.
- `public/app.js`: interface en navigatie.
- `public/offline-api.js`: lokale API op IndexedDB.
- `public/domain.js`, `public/csv.js`, `public/seed.js`: gedeelde domeinlogica, CSV en startgegevens.
- `public/kader.json`, `public/data.json`: startbestanden die bij de eerste start worden geladen.
- `public/sw.js`: service worker voor offline caching.
- `public/manifest.webmanifest`, `public/icon.svg`: installeerbare app en CM-logo.
- `public/styles.css`: lichtblauwe huisstijl, oranje knoppen en portraitlayout.

## Tests

`npm test` omvat tests voor domeinlogica, rapporten, groep verwijderen en de aanwezigheid van alle offline PWA-assets en het portretmanifest.
