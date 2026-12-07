# SSL Manager – webové rozhraní

Responzivní webové rozhraní pro přípravu konfigurace aplikace SSL Manager, která spravuje self-signed SSL certifikáty a certifikační autority. Rozhraní je vytvořené v HTML, CSS a JavaScriptu bez CSS a JavaScript frameworků. Certifikáty samo negeneruje; ukládá jejich parametry v prohlížeči a připravuje konfigurační soubor pro serverovou aplikaci.

## Spuštění

Otevřete `index.html` v moderním prohlížeči, případně použijte již běžící lokální webový server. Data se ukládají do `localStorage` pro danou webovou adresu a profil prohlížeče; nemají automatickou dobu expirace a zůstávají uložená, dokud je nesmažete v aplikaci nebo nevymažete data webu v prohlížeči. Nový profil neobsahuje žádné serverové certifikáty.

## Stránky a funkce

- **Úvod (`index.html`)** – souhrn aktuálních certifikátů, certifikačních autorit, intervalu daemonu a stavu konfigurace; rozložení se přizpůsobuje šířce obrazovky.
- **Certifikační autority (`nastaveni-ca.html`)** – přidání, úprava a odebrání více CA s kontrolou povinných údajů, e-mailu a platnosti. CA používanou serverovým certifikátem nelze odebrat.
- **Serverové certifikáty (`nastaveni-certifikatu.html`)** – správa certifikátů, DNS názvů, IP adres, cesty, platnosti, prahu obnovy a podepisující CA; seznam lze vyhledávat podle názvu, DNS, IP, cesty, organizace, e-mailu nebo CA.
- **Výchozí hodnoty a daemon (`nastaveni.html`)** – výchozí parametry certifikátů, interval obnovy, `LiveConfigReload` a notification webhooky s URL, `PostData` a volbou oznámení při úspěchu či chybě.
- **Konfigurace (`konfigurace.html`)** – náhled, validace, kopírování a stažení výsledného JSON; import JSON po ověření dat nahradí aktuální konfiguraci v prohlížeči. Stránka obsahuje také možnost smazat všechna lokální data.

Import a export používají JSON strukturu aplikace SSL Manager: `CACertificates`, `CertificatesDefaults`, `Certificates` a `Daemon`. Import kontroluje strukturu a hodnoty před změnou uložených dat a upozorní na jejich nahrazení. Konfiguraci vždy ověřte v cílovém prostředí; zejména cesty k souborům, vlastníky a oprávnění.

## Soubory

- `index.html` – úvodní stránka,
- `konfigurace.html` – náhled, import a export konfigurace,
- `nastaveni-ca.html` – správa certifikačních autorit,
- `nastaveni-certifikatu.html` – správa serverových certifikátů a vyhledávání,
- `nastaveni.html` – výchozí hodnoty, daemon a webhooky,
- `styles.css` – společný vzhled a responzivní breakpointy,
- `app.js` – validace, interakce, import/export JSON a ukládání v `localStorage`.
