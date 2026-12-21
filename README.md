# CousMetrics

*Elke beweging in kaart.*

CousMetrics is een online leerlingvolgsysteem voor bewegingsonderwijs op de basisschool. Computer en telefoon gebruiken dezelfde interface en dezelfde gedeelde database.

## Starten

Vereiste: Node.js 22.5 of nieuwer. De online versie gebruikt de ingebouwde SQLite-module van Node.js en heeft geen externe packages nodig.

```bash
npm start
```

Open `http://127.0.0.1:3000`. Bij de eerste start maak je het eerste docentaccount aan. Daarna log je in met e-mailadres en wachtwoord.

Op Windows kun je ook dubbelklikken op `start.bat` in de uitgepakte map.

Tests draaien met:

```bash
npm test
```

## Online synchronisatie

- Alle groepen, leerlingen, assessments en rapportinstellingen staan in `data/cousmetrics.sqlite` op de server.
- Computer en telefoon gebruiken dezelfde beveiligde API en zien daarom dezelfde gegevens.
- De interface ververst automatisch elke 15 seconden en bij het terugkeren naar het venster, tenzij je aan het typen bent.
- Wachtwoorden worden met scrypt gehasht. Sessies gebruiken HttpOnly-cookies.
- Bij een nieuwe database worden de gegevens uit `data/data.json` gemigreerd. Daarna is SQLite de bron van waarheid.

## Online hosten

Voor online gebruik is een aparte host nodig met Node.js 22.5 of nieuwer, persistente opslag voor de SQLite-database en HTTPS. De host bepaalt `HOST` en `DATABASE_FILE`. Zet `COUSMETRICS_SECURE_COOKIE=true` bij HTTPS voor veilige cookies.

Ik verstrek geen tunnel- of openbare sandbox-instructies. Deployment gebeurt pas na aparte goedkeuring bij een host die jij kiest.

## Vereenvoudigde navigatie

- Het startscherm toont alle groepen, de optie **Nieuwe groep importeren** en de knop **Instellingen**. Bij elke groep staan aparte knoppen **Beoordelen** en **Verwijderen**.
- Klik op een groep voor het menu met **Groepsrapport** en **Leerlingenrapport**.
- **Groepsrapport** toont een lijndiagram met leerlingenscores en het klasgemiddelde. Je kiest tussen totaalbewegingsniveau en één leerlijn.
- **Leerlingenrapport** toont scores per periode, het gemiddelde per leerlijn en het totaal gemiddelde.
- **Instellingen** bevat kaderbeheer, feature flags en niveaubeschrijvingen. Hier kun je ook de laatste wijziging herstellen.

## Voorbeeldgegevens

Bij een nieuwe database worden twee groepen (`4a` en `5a`) met elk tien verzonnen leerlingen gemigreerd. Balanceren in periode 1 bevat voorbeeldbeoordelingen. Alle namen zijn fictief.

## Structuur van de code

- `kader.json`: kaderinhoud, periodieke leerlijnen, bouwniveaus en feature flags.
- `server/storage.js`: SQLite-schema, migratie, gedeelde opslag en undo.
- `server/auth.js`: wachtwoordhashing, accounts en sessies.
- `server/domain.js`: domeinlogica voor assessments, rapporten en gemiddelden.
- `server/app.js`: beveiligde HTTP-API en statische bestanden.
- `public/`: de responsive interface met login en automatisch verversen.
- `data/cousmetrics.sqlite`: de gedeelde online database, aangemaakt bij de eerste start.

## Tests

`npm test` omvat tests voor domeinlogica, rapporten, SQLite-migratie, undo, wachtwoorden en sessies.
