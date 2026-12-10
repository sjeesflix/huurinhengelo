# Huur in Hengelo — concept

*Hengelo (Gld), gemeente Bronckhorst, Achterhoek.*

## In één zin
Een platform waar verhuurders hun panden **permanent** tonen — ook als ze verhuurd zijn — zodat
geïnteresseerden zich per pand op een **shortlist** kunnen zetten. Komt het pand vrij, dan benadert de
verhuurder direct die shortlist.

## Het probleem
- Een pand staat pas online als het al leeg staat of bijna leeg komt. Dan begint het zoeken naar een huurder pas.
- Elke week leegstand is gemiste huur voor de verhuurder, en een woning of bedrijfsruimte die niemand gebruikt,
  terwijl er een tekort is.
- Huurders kunnen alleen reageren op wat *nu* vrij is. Wie precies dát kantoor of dát huis wil, kan niets.

## Het idee
| | Funda / Pararius / Funda in Business | Huur in Hengelo |
|---|---|---|
| Wat staat erop | alleen wat nu vrij is | **alle** verhuurpanden, verhuurd of niet |
| Na verhuur | advertentie verdwijnt | pand blijft staan als *verhuurd* |
| Reageren | alleen op beschikbaar aanbod | ook op verhuurde panden → **shortlist** |
| Bij opzegging | opnieuw adverteren en wachten | shortlist direct benaderen |

**Voordelen voor de verhuurder:** kortere leegstand, minder werk, inzicht in de vraag naar zijn pand.
**Voordelen voor de huurder:** je kunt je melden voor de plek die je echt wilt, ook als die nu bezet is.
**Maatschappelijk:** minder leegstand van woningen en bedrijfsruimte.

## Pandstatussen
1. **Beschikbaar** — kan nu gehuurd worden.
2. **Binnenkort beschikbaar** — huur is opgezegd, met datum *beschikbaar vanaf*. Dit is het moment waarop de shortlist wordt benaderd.
3. **Verhuurd** — bezet, maar je kunt je op de shortlist zetten.

## Categorieën
Woning · Appartement · Kamer/studio · Kantoorruimte · Bedrijfsruimte/hal · Winkelruimte · Opslag/garagebox · Overig.
Woonruimte en bedrijfsmatig vastgoed hebben andere regels (zie *Wet goed verhuurderschap* hieronder), dus de app weet welke categorieën woonruimte zijn.

## Accounts en rollen
Eén login per persoon (e-mailadres), met een rol:
- **Huurder:** alleen e-mail nodig. Kan reageren op panden en op shortlists staan. Kan géén panden plaatsen.
- **Verhuurder:** vult daarnaast naam, telefoonnummer, optioneel bedrijfsnaam en KvK-nummer in, en gaat akkoord met de huisregels.
  Kan panden plaatsen en de shortlists van zijn eigen panden zien. Kan ook zelf reageren op andere panden.
- **Beheerder:** alles, plus moderatie en een overzicht van verhuurders. Alleen in de database toe te kennen.

Er zijn twee knoppen: **Inloggen** (e-mail en wachtwoord) en **Account maken**. Bij account maken vul je naam, e-mail,
wachtwoord en telefoon in, en kies je "Ik zoek een pand" of "Ik verhuur panden"; verhuurders vullen ook bedrijfsgegevens in
en gaan akkoord met de huisregels. Beheerder kun je niet zelf worden: een bestaande beheerder wijst je aan via Beheer → Gebruikers. Een huurder kan later met hetzelfde account verhuurder worden;
zijn shortlists blijven bestaan. De database dwingt dit af: alleen verhuurders kunnen panden en foto's opslaan,
niemand kan zichzelf beheerder maken, en een verhuurder kan pas verhuurder zijn als naam, telefoon en akkoord ingevuld zijn.
Wachtwoorden worden door Supabase versleuteld opgeslagen; er is een 'wachtwoord vergeten'-functie per e-mail.

## Pandgegevens
- **Titel** wordt automatisch gemaakt uit type en adres, bv. "Twee-onder-een-kapwoning, Dorpsstraat 12".
- **Type per categorie** (vrijstaand, twee-onder-een-kap, rijtjeswoning, bovenwoning, bedrijfsunit in verzamelgebouw, …).
- **Adres verplicht:** straat, huisnummer, postcode (gecontroleerd op Nederlands formaat) en plaats.
- **Huur:** prijs per maand of "prijs op aanvraag", servicekosten, exclusief btw (bedrijfsmatig).
- **Kenmerken** afhankelijk van de categorie: woon-/gebruiksoppervlakte, perceeloppervlakte, kamers, slaapkamers, badkamers,
  verdieping, bouwjaar, energielabel, oplevering, buitenruimte, parkeren, huisdieren, soort huurcontract, vrije hoogte,
  minimale huurtermijn en voorzieningen (overheaddeur, krachtstroom, glasvezel, …). Alle kenmerken zijn optioneel.
- **Omschrijving en selectiecriteria** zijn optioneel.
- Alle keuzelijsten staan op één plek: `js/fields.js`.

## De shortlist
- Een geïnteresseerde zet zich op de lijst met naam, e-mail, optioneel telefoon en een korte motivatie
  (bijv. "ZZP'er, zoek kantoor voor 2 personen per 2027").
- Publiek zichtbaar is alleen het **aantal** geïnteresseerden ("12 mensen op de shortlist"). Dat is sociaal bewijs voor de
  verhuurder en een signaal voor de huurder.
- Alleen de eigenaar van het pand ziet de namen en contactgegevens.
- **Interesse verloopt na 6 maanden**, tenzij de huurder die verlengt (één klik, met een herinneringsmail). Zo blijft de lijst
  actueel: een shortlist vol mensen die al lang iets anders gevonden hebben, is niets waard.
- Bij *Binnenkort beschikbaar* kan de verhuurder met één knop de hele shortlist mailen (v1: via een BCC-mail vanuit zijn eigen
  mailprogramma; v2: automatische melding vanuit het platform).

## Wet goed verhuurderschap (woonruimte)
Sinds 2023 moeten verhuurders van woonruimte transparant selecteren met objectieve, niet-discriminerende
criteria, die werkwijze openbaar maken, en afgewezen kandidaten uitleggen waarom iemand anders is gekozen.
Het platform helpt hierbij en vermijdt zelf risico:
- Bij woonruimte kan de verhuurder **selectiecriteria** opgeven (optioneel); die staan dan publiek op de pandpagina.
- De shortlist vraagt **geen** gegevens die tot discriminatie kunnen leiden (geen foto, leeftijd, nationaliteit enz.).
- De shortlist staat standaard op volgorde van aanmelding.
- (v2) Sjabloonbericht voor afgewezen kandidaten met de reden.

## Data en hosting (alles gratis te starten)
- **Website:** statische site op **GitHub Pages** (gratis, met eigen domein huurinhengelo.nl en gratis HTTPS).
- **Database, login en foto's:** **Supabase**, regio **Frankfurt (EU)**. De gratis laag biedt een Postgres-database, inloggen via e-mail en
  opslag voor foto's. Dit is genoeg voor een lokale start met honderden panden.
- GitHub Pages kan zelf geen gegevens opslaan; daarom praat de website rechtstreeks met Supabase. De publieke sleutel in de code
  is daarvoor bedoeld: de beveiliging zit in de **Row Level Security**-regels in de database (`supabase/schema.sql`), niet in de sleutel.
- **Overstappen kan altijd:** Supabase is gewone Postgres, dus de data is te exporteren.

### Wie mag wat (afgedwongen in de database)
| Gegevens | Wie mag lezen | Wie mag schrijven |
|---|---|---|
| Goedgekeurde panden | iedereen | eigenaar |
| Panden in afwachting/afgewezen | eigenaar, beheerder | eigenaar |
| Shortlist (namen, contact) | eigenaar van het pand, de huurder zelf, beheerder | de huurder zelf |
| Aantal op shortlist | iedereen | — |
| Meldingen | beheerder | ingelogde gebruikers |

### AVG / privacy
- Data blijft in de EU (Supabase Frankfurt).
- Minimale gegevens; geen tracking-cookies, alleen een sessie voor het inloggen.
- Gebruikers kunnen hun interesses intrekken en hun account laten verwijderen.
- Interesses verlopen automatisch (zie hierboven).
- Privacyverklaring op de site (concept, nog juridisch te laten checken).
- **Bewoonde woningen: alleen buitenfoto's**, uit respect voor de zittende huurder. De verhuurder bevestigt dit bij het plaatsen, de database dwingt de bevestiging af, en de beheerder controleert het bij moderatie.

## Moderatie
1. **Elk nieuw pand begint als *in afwachting*** en is pas zichtbaar na goedkeuring door de beheerder. Bij een lokale start is dit
   prima te doen en het voorkomt spam en nep-advertenties vanaf dag één.
2. Wijzigt een verhuurder tekst of foto's van een goedgekeurd pand, dan gaat het opnieuw ter beoordeling.
   Alleen de status wijzigen (verhuurd ↔ beschikbaar) gaat direct, omdat die snel moet kunnen.
3. **Meldknop** op elk pand ("klopt niet", "oplichting", "discriminerend", "ongepast").
4. Huisregels: alleen echte verhuurpanden, geen koop, geen vakantieverhuur per nacht, geen betalingen buiten het
   huurcontract, geen discriminerende eisen.
5. Later: *vertrouwde verhuurder* (na X goedgekeurde panden direct publiceren), verificatie via KvK-nummer of iDIN,
   automatische tekstcontrole op verboden woorden ("geen buitenlanders", vooruitbetalen, etc.).
6. Foto's worden in de browser verkleind (max 1600 px) voordat ze geüpload worden; dat spaart opslag.

## Verdienmodel
Geld is in het begin niet de drijfveer. Eerst moet het een groot platform worden: veel panden en veel mensen op shortlists.
Pas dan is er waarde om op meerdere manieren uit te halen. Daarom:
- **Fase 1 (nu):** volledig gratis, voor verhuurders én huurders. Doel: aanbod en bereik.
- **Later, als er tractie is.** Mogelijke manieren, niet allemaal tegelijk:
  - een bedrag per pand per maand voor verhuurders (bijvoorbeeld € 2 of meer, afhankelijk van de waarde die het oplevert);
  - extra's voor verhuurders: automatische meldingen naar de shortlist, statistieken, uitgelichte panden;
  - accounts voor makelaars en beheerders met veel panden;
  - inzicht in de vraag per regio (geanonimiseerd) voor gemeenten, ondernemersverenigingen en beleggers;
  - samenwerking met gemeenten rond leegstand.
- Huurders blijven altijd gratis. Betaalde onderdelen worden ruim van tevoren aangekondigd.

## Groeipad
1. **Hengelo (Gld)** — persoonlijk benaderen van verhuurders (eigen netwerk, ondernemers in het centrum, eigenaren op het bedrijventerrein, boeren met vrijgekomen schuren).
2. **Gemeente Bronckhorst** — Zelhem, Vorden, Steenderen, Keppel, Hummelo. Hengelo alleen is te klein voor een levendig aanbod.
3. **Achterhoek** — Doetinchem, Zutphen, Lochem, Winterswijk.
4. **Gelderland / landelijk.**
De code ondersteunt nu al een veld *plaats*; uitbreiden is vooral een kwestie van domein en marketing.
Optie: één platform met regionale domeinen (huurinhengelo.nl, huurindeachterhoek.nl) die naar een gefilterde weergave wijzen.

## Roadmap
**v1 (deze repo)**
- [x] Aanbod bekijken en filteren (categorie, status, plaats, prijs)
- [x] Pandpagina met status, *beschikbaar vanaf*, aantal op shortlist
- [x] Inloggen met e-maillink
- [x] Pand aanbieden/bewerken met foto's, status wijzigen
- [x] Shortlist: aanmelden, intrekken, eigenaar ziet lijst, BCC-mail naar shortlist
- [x] Moderatie: goedkeuren/afwijzen, meldingen
- [x] Demomodus zonder database (voor het testen en laten zien)

**v2**
- Automatische e-mail naar de shortlist bij *binnenkort beschikbaar* (Supabase Edge Function + Resend)
- Herinneringsmail om interesse te verlengen
- Zoekprofielen: "mail me als er een kantoor > 50 m² in Bronckhorst bijkomt"
- Kaartweergave
- Account verwijderen in de app

**v3**
- Eerste verdienmodellen (zie Verdienmodel), betalingen via Mollie
- Verificatie verhuurders, statistieken, makelaarsaccounts
- Regio's

## Open vragen
- Willen we huurprijzen verplicht maken, of "prijs op aanvraag" toestaan (gebruikelijk bij bedrijfsruimte)? → nu optioneel.
- Mag een huurder zien *op welke plek* hij op de shortlist staat? → nu niet, om verkeerde verwachtingen te voorkomen.
- Laten we makelaars toe in fase 1? → aanbevolen: ja, het vult het aanbod snel.
