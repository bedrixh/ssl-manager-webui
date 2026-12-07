# SSL Manager – vibecoded konfigurátor

Vibecoded webové rozhraní pro vizuální přípravu konfigurace aplikace [`bedrixh/ssl-manager`](https://github.com/bedrixh/ssl-manager). Umožňuje spravovat certifikační autority, serverové certifikáty a nastavení daemonu a exportovat jejich konfiguraci do JSON. Samo certifikáty negeneruje ani neobnovuje; nemá backend ani přihlašování. Je vytvořené v HTML, CSS a JavaScriptu bez CSS a JavaScript frameworků.

## Spuštění a ukládání dat

Otevřete projekt v moderním prohlížeči, nejlépe přes lokální webový server. Data se ukládají do `localStorage` pro danou webovou adresu a profil prohlížeče; nejsou sdílena mezi prohlížeči ani zařízeními. Uložení nemá automatickou dobu expirace. Data zůstanou v prohlížeči, dokud je nesmažete tlačítkem **Smazat vše** nebo nevymažete data webu v nastavení prohlížeče.

Nový profil obsahuje výchozí konfigurovatelnou autoritu `RootCA`, ale žádné serverové certifikáty.

## Stránky

- **Úvod (`index.html`)** – přehled počtu certifikátů a autorit, intervalu daemonu a stavu konfigurace; responzivní rozložení pro různé šířky obrazovky.
- **Certifikační autority (`nastaveni-ca.html`)** – přidání, úprava a odebrání více CA. Formulář kontroluje povinné hodnoty, formát e-mailu a platnost. CA používanou serverovým certifikátem nelze smazat a v konfiguraci musí zůstat alespoň jedna.
- **Serverové certifikáty (`nastaveni-certifikatu.html`)** – správa DNS názvů, IP adres, cesty, organizace, e-mailu, platnosti, prahu obnovy a podepisující CA. Formulář ověřuje DNS, IP, rozsahy platnosti a výběr existující CA. Vyhledávání prochází název, DNS, IP, cestu, organizaci, e-mail i CA.
- **Výchozí hodnoty a daemon (`nastaveni.html`)** – výchozí parametry certifikátů, výchozí CA, interval obnovy, `LiveConfigReload` a notification webhooky. Webhook obsahuje URL, `PostData` ve formě JSON objektu a přepínače pro oznámení při úspěchu nebo chybě. Textové hodnoty `PostData` mohou používat proměnné ssl-manageru, například `%status%` a `%message%`.
- **Konfigurace (`konfigurace.html`)** – náhled výsledného JSON, validace, kopírování do schránky, stažení souboru, import JSON a smazání všech lokálních dat.

## Import a export konfigurace

Export používá JSON pole `CACertificates`, `CertificatesDefaults`, `Certificates` a `Daemon`. Import před uložením kontroluje strukturu a hodnoty, zobrazí potvrzení a až poté nahradí aktuální data. Vedle plurálních názvů polí podporuje také jednotná `CACertificate`, `Certificate` a `Daemon.NotificationWebhook`, která mohou být použita v konfiguracích odvozených z Go/TOML tagů. Chybějící údaje jednotlivých certifikátů se doplní z `CertificatesDefaults`, pokud to pravidla konfigurace umožňují.

Před použitím konfigurace na serveru ověřte, že cesty, vlastníci a oprávnění odpovídají cílovému prostředí.

## Soubory

- `index.html` – úvodní stránka,
- `konfigurace.html` – import, validace a export konfigurace,
- `nastaveni-ca.html` – správa certifikačních autorit,
- `nastaveni-certifikatu.html` – správa a vyhledávání certifikátů,
- `nastaveni.html` – výchozí hodnoty, daemon a webhooky,
- `styles.css` – společný vzhled a responzivní breakpointy,
- `app.js` – inicializace skriptu stránky,
- `app-core.js` – sdílené úložiště, validace a sestavení konfigurace,
- `app-home.js`, `app-authorities.js`, `app-certificates.js`, `app-settings.js` a `app-configuration.js` – logika jednotlivých stránek,
- `kucera_bedrich.txt` – téma semestrálního projektu.
