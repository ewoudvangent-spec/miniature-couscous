# CousMetrics

*Elke beweging in kaart.*

CousMetrics is een lokaal leerlingvolgsysteem voor bewegingsonderwijs op de basisschool. De interface is Nederlandstalig en vereenvoudigd tot groepen, rapporten en instellingen.

## Starten

Vereiste: Node.js 20 of nieuwer. Er zijn geen packages of externe diensten nodig.

```bash
npm start
```

Op Windows kun je de app ook starten door dubbel te klikken op `start.bat` in de uitgepakte map.

Open `http://127.0.0.1:3000`. De server bindt standaard alleen aan loopback. Gebruik `PORT=3100 npm start` als poort 3000 al bezet is.

Tests draaien met:

```bash
npm test
```

## Vereenvoudigde navigatie

- Het startscherm toont alle groepen, de optie **Nieuwe groep importeren** en de knop **Instellingen**. Bij elke groep staan aparte knoppen **Beoordelen** en **Verwijderen**. Beoordelen opent snel beoordelen met die groep al gekozen. Verwijderen vraagt om bevestiging en verwijdert ook de leerlingen, assessments en rapportinstellingen van die groep; via **Herstel laatste wijziging** kun je dit terugdraaien.
- Klik op een groep voor het menu met alleen **Groepsrapport** en **Leerlingenrapport**.
- **Groepsrapport** toont een lijndiagram met leerlingenscores en het klasgemiddelde. Je kiest tussen totaalbewegingsniveau (alle leerlijnen bij elkaar) of één leerlijn.
- **Leerlingenrapport** toont alle leerlingen. Klik op een leerling voor scores per periode, het gemiddelde per leerlijn en het totaal gemiddelde over alle perioden en leerlijnen.
- **Instellingen** bevat kaderbeheer, feature flags en het schrijven van opdrachten en niveaubeschrijvingen. De knop voor het herstellen van de laatste wijziging is hier zichtbaar.

De groepsrapporten gebruiken alle perioden in het schooljaar van de groep. Gemiddelden worden afgerond op één decimaal. Assessments zonder niveau tellen niet mee.

## Voorbeeldgegevens

Bij de eerste start worden twee groepen (`4a` en `5a`) met elk tien verzonnen leerlingen aangemaakt. Balanceren in periode 1 bevat voorbeeldbeoordelingen. Alle namen zijn fictief.

## Nieuwe groep importeren

Op het startscherm kun je een groep importeren met:

- groepnaam;
- bouw (`3/4`, `5/6` of `7/8`);
- schooljaar;
- optioneel een CSV-bestand met leerlingen.

CSV-kolommen: `voornaam;achternaam_initial`, bijvoorbeeld `Noah;J`. Een kopregel is optioneel. Duplicaten binnen de groep worden overgeslagen.

## Structuur van de code

- `kader.json`: kaderinhoud, periodieke leerlijnen, bouwniveaus en feature flags.
- `server/domain.js`: domeinlogica voor assessments, groepsrapporten, leerlingenrapporten, cijfers en rapportzichtbaarheid.
- `server/storage.js`: lokale JSON-opslag en herstel van laatste wijzigingen.
- `server/app.js`: lokale HTTP-API en statische bestanden.
- `server/csv.js`: CSV-import en -export.
- `server/seed.js`: fictieve startgegevens.
- `public/`: de vereenvoudigde responsive interface.
- `data/data.json`: groepen, leerlingen, assessments en rapportinstellingen.
- `data/history.json`: tot 20 herstelpunten.

## Gemaakte keuzes

- Dependency-vrije Node.js-server met een eenvoudige JavaScript-interface in plaats van Vite en React.
- Lokale JSON-opslag; leerlinggegevens verlaten het apparaat niet.
- De zichtbare interface is vereenvoudigd tot groepen, rapporten en instellingen. De assessment-API en lokale gegevens blijven behouden voor latere uitbreiding.
- Er is geen inlog. De API is apart van interface en opslag gestructureerd, zodat later authenticatie kan worden toegevoegd.
- Extra leerlijnen Werkhouding, Samen bewegen en Bewegen en regelen hebben een feature flag in `kader.json` en staan standaard uit.

## Kader aanpassen

Open **Instellingen** om per periode 2 of 3 leerlijnen te kiezen en opdrachten en niveaubeschrijvingen per bouw te bewerken. Je kunt ook `kader.json` direct bewerken en de server herstarten.

Per periode staat in `periodConfig` een array met 2 of 3 leerlijn-IDs. Per leerlijn en bouw staan `assignments` en vijf niveaubeschrijvingen in `levels`.
