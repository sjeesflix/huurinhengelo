# Huur in Hengelo

Platform voor het te huur aanbieden van vastgoed, waarop panden **ook blijven staan als ze verhuurd zijn**.
Geïnteresseerden zetten zich per pand op een shortlist; bij opzegging benadert de verhuurder direct die lijst.

Het volledige concept (rollen, shortlist, moderatie, privacy, verdienmodel, roadmap) staat in [CONCEPT.md](CONCEPT.md).

## Techniek
- **Statische website** (HTML, CSS, JavaScript-modules, geen build-stap) → gehost op **GitHub Pages**.
- **Supabase** (EU, Frankfurt) voor database, inloggen via e-maillink en foto-opslag. Gratis laag.
- Zonder Supabase-gegevens draait de site als **testversie**: accounts en panden worden alleen in de browser van de bezoeker bewaard. Het eerste account dat je daar maakt is beheerder.

```
index.html          app-shell
css/style.css       vormgeving
js/config.js        Supabase-URL en publieke sleutel (leeg = demo)
js/data.js          datalaag: Supabase óf demo
js/fields.js        categorieën, types en kenmerken van panden
js/app.js           pagina's en routing (#/...)
supabase/schema.sql tabellen, beveiligingsregels (RLS), opslag
CONCEPT.md          productconcept
```

## Lokaal draaien
```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Live zetten met echte database (± 15 minuten)
1. Maak een gratis account op [supabase.com](https://supabase.com) en een nieuw project. Kies regio **Central EU (Frankfurt)**.
2. Ga naar **SQL Editor**, plak de inhoud van `supabase/schema.sql` en klik **Run**.
3. Ga naar **Authentication → URL Configuration** (inloggen gaat met e-mail en wachtwoord; nieuwe accounts bevestigen hun e-mailadres via een link):
   - *Site URL*: `https://huurinhengelo.nl` (of het github.io-adres zolang het domein nog niet gekoppeld is)
   - *Redirect URLs*: voeg beide adressen toe.
4. Ga naar **Project Settings → API** en kopieer *Project URL* en de *anon public* sleutel naar `js/config.js`. Commit en push.
5. Maak op de site een account aan, en maak jezelf eenmalig beheerder in de SQL Editor:
   ```sql
   update public.profiles set is_admin = true where email = 'jouw@email.nl';
   ```
   Andere beheerders wijs je daarna aan op de site, via **Beheer → Gebruikers**.
6. (Aanbevolen) **Authentication → Emails → SMTP**: koppel een eigen mailafzender (bijv. via Resend of je eigen mailhost),
   want de standaard-mail van Supabase is beperkt tot een paar berichten per uur.

## Domein huurinhengelo.nl koppelen
1. Repo → **Settings → Pages → Custom domain**: `huurinhengelo.nl`, opslaan.
2. Bij je domeinregistrar de DNS aanpassen:
   - `A`-records voor `huurinhengelo.nl` naar `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
   - `CNAME` voor `www` naar `<github-gebruikersnaam>.github.io`
3. Na een paar minuten tot uren: **Enforce HTTPS** aanvinken.
