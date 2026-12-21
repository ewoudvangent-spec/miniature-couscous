# Gymgrip

Gymgrip is een werkend prototype van een leerlingvolgsysteem voor bewegingsonderwijs op de basisschool. De interface is Nederlandstalig en is gemaakt voor tablet en telefoon, met grote knoppen voor beoordelen in de gymzaal.

## Starten

Vereiste: Node.js 20 of nieuwer. Er zijn geen packages of externe diensten nodig.

```bash
npm start
```

Open `http://127.0.0.1:3000`. De server bindt standaard alleen aan loopback en is dus niet publiek bereikbaar. Gebruik `PORT=3100 npm start` als poort 3000 al bezet is.

Tests draaien met:

```bash
npm test
```

## Voorbeeldgegevens

Bij de eerste start worden twee groepen (`4a` en `5a`) met elk tien verzonnen leerlingen aangemaakt. Ook bevat Balanceren in periode 1 voorbeeldbeoordelingen. Alle namen zijn fictief. Rapporten staan standaard op concept en zijn daarom verborgen.

## Structuur van de code

- `kader.json`: alle kaderinhoud, periodieke leerlijnen, bouwniveaus en feature flags. Deze inhoud staat niet in de interfacecode.
- `server/domain.js`: pure domeinlogica voor assessments, niveaus, cijfers en rapportzichtbaarheid.
- `server/storage.js`: lokale JSON-opslag en het herstellen van laatste wijzigingen.
- `server/app.js`: lokale HTTP-API en statische bestanden.
- `server/csv.js`: CSV-import en -export.
- `server/seed.js`: fictieve startgegevens.
- `public/`: de responsive interface in HTML, CSS en JavaScript.
- `data/data.json`: lokaal opgeslagen groepen, leerlingen, assessments en rapportinstellingen.
- `data/history.json`: tot 20 herstelpunten voor de knop **Herstel laatste wijziging**.

## Gemaakte keuzes

- Gekozen voor een dependency-vrije Node.js-server met een eenvoudige JavaScript-interface in plaats van Vite en React. Dit houdt het prototype offline, klein en direct-startbaar.
- Opslag is een lokaal JSON-bestand, niet SQLite en niet de cloud. Leerlinggegevens verlaten het apparaat niet.
- Bij **Snel beoordelen** is ook een periodekeuze toegevoegd, omdat een assessment een periode nodig heeft. De groep levert het schooljaar.
- Een niveau is het enige verplichte veld. Datum vult automatisch met vandaag en een opmerking is optioneel via de knop **Opmerking**.
- Wijzigingen worden direct opgeslagen. De laatste 20 wijzigingen kunnen via **Herstel laatste wijziging** worden teruggedraaid.
- Het schooljaar loopt van augustus tot en met juli en wordt bij nieuwe voorbeeldgegevens automatisch bepaald.
- Het groepsoverzicht toont per leerlijn het klasgemiddelde, een totaal gemiddelde en bij elke leerling het verschil met het gemiddelde van die leerlijn. Gemiddelden zijn afgerond op één decimaal; assessments zonder niveau tellen niet mee.
- Rapporten zijn standaard verborgen. De docent kan een leerling of hele groep beschikbaar zetten, optioneel met een startdatum. Een instelling op leerlingniveau heeft voorrang op de groepsinstelling.
- De standaardcijferomrekening is niveau 1 = 5, 2 = 6, 3 = 7, 4 = 8 en 5 = 9. Deze is aanpasbaar in **Rapporten**.
- De extra leerlijnen Werkhouding, Samen bewegen en Bewegen en regelen hebben een feature flag in `kader.json` en staan standaard uit.
- Er is geen inlog. De API is apart van de interface en opslag gestructureerd, zodat later authenticatie kan worden toegevoegd.

## Kader aanpassen

Open **Kader beheren** om per periode 2 of 3 leerlijnen te kiezen en opdrachten en niveaubeschrijvingen per bouw te bewerken. De overige leerlijnen hebben al dezelfde lege structuur als Balanceren.

Je kunt ook `kader.json` direct bewerken. Herstart de server na handmatige wijzigingen. Per periode staat in `periodConfig` een array met 2 of 3 leerlijn-IDs. Per leerlijn en bouw staan `assignments` en vijf niveaubeschrijvingen in `levels`.

## Import en export

Voor leerlingenimport gebruik je CSV met de kolommen `voornaam;achternaam_initial`, bijvoorbeeld:

```csv
voornaam;achternaam_initial
Noah;J
Saar;M
```

Een kopregel is optioneel en komma's werken ook. Duplicaten binnen dezelfde groep worden overgeslagen. Alle assessments zijn te exporteren als CSV via **Import & export**. Een beschikbaar rapport heeft ook een eigen CSV-export en afdrukweergave.
