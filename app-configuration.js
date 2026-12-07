(() => {
  "use strict";
  const { AUTHORITIES_KEY, ACTIVE_AUTHORITY_KEY, CERTIFICATES_KEY, CONFIG_SETTINGS_KEY, LEGACY_AUTHORITY_KEY, el, txt, isObj, sameName, plural, defaultConfigSettings, buildConfiguration, showToast } = window.SslManager;

  window.SslManager.initializers.push(() => {
    const code = document.querySelector(".code-card pre code");
    if (!code) return;
    const copy = el("copyConfig");
    const download = el("downloadConfig");
    const error = el("configurationError");
    const configFile = el("configFile");

    function refreshConfiguration() {
      const config = buildConfiguration();
      const err = config.CACertificates.length ? "" : "Přidejte alespoň jednu certifikační autoritu.";
      txt("configurationAuthorityCount", plural(config.CACertificates.length, "položka", "položek"));
      txt("configurationCertificateCount", plural(config.Certificates.length, "položka", "položek"));
      txt("configurationRenewInterval", plural(config.Daemon.RenewIntervalDays, "den", "dní"));
      error.textContent = err;
      error.hidden = !err;
      code.textContent = err ? "" : JSON.stringify(config, null, 2);
      copy.disabled = Boolean(err);
      download.disabled = Boolean(err);
      return !err;
    }

    refreshConfiguration();

    copy?.addEventListener("click", async () => {
      if (!refreshConfiguration()) return;
      try {
        await navigator.clipboard.writeText(code.textContent);
        showToast("Konfigurace byla zkopírována.");
      } catch {
        const range = document.createRange();
        range.selectNodeContents(code);
        window.getSelection()?.removeAllRanges();
        window.getSelection()?.addRange(range);
        showToast("Konfigurace je vybraná. Použijte Ctrl+C.");
      }
    });

    download?.addEventListener("click", () => {
      if (!refreshConfiguration()) return;
      const url = URL.createObjectURL(new Blob([code.textContent], { type: "application/json" }));
      Object.assign(document.createElement("a"), { href: url, download: "ssl-manager.json" }).click();
      URL.revokeObjectURL(url);
      showToast("JSON konfigurace byla stažena.");
    });

    el("importConfig")?.addEventListener("click", () => configFile?.click());
    configFile?.addEventListener("change", async () => {
      const file = configFile.files?.[0];
      configFile.value = "";
      if (!file) return;

      try {
        const parsed = JSON.parse(await file.text());
        if (!isObj(parsed)) throw new Error("Kořen JSON konfigurace musí být objekt.");
        const { CertificatesDefaults: rawDefaults = {}, Daemon: rawDaemon, CACertificates: rawAuthorities = [], Certificates: rawCertificates = [] } = parsed;
        if (!isObj(rawDefaults) || !isObj(rawDaemon) || !Array.isArray(rawAuthorities) || !Array.isArray(rawCertificates)) {
          throw new Error("Konfigurace musí obsahovat objekty CertificatesDefaults a Daemon a pole CACertificates a Certificates.");
        }

        const fallback = defaultConfigSettings();
        const firstCA = rawAuthorities.find((i) => isObj(i) && typeof i.Name === "string")?.Name || "";
        const defaults = { ...fallback.CertificatesDefaults, ...rawDefaults };
        if (!defaults.CACertName) defaults.CACertName = firstCA;

        const daemon = {
          ...fallback.Daemon,
          ...rawDaemon,
          NotificationWebhooks: Array.isArray(rawDaemon.NotificationWebhooks) ? rawDaemon.NotificationWebhooks : [],
          LiveConfigReload: rawDaemon.LiveConfigReload ?? "",
        };

        const now = Date.now();
        const authorities = rawAuthorities.map((item, i) => ({
          id: `import-ca-${now}-${i}`,
          name: item.Name || "",
          path: item.Path || "",
          organization: item.OrganizationName || "",
          email: item.Email || "",
          validDays: item.ValidDays,
          renewThreshold: item.RenewThresholdDays,
        }));
        const certificates = rawCertificates.map((item, i) => ({
          id: `import-cert-${now}-${i}`,
          name: item.Name || "",
          path: item.Path || "",
          organization: item.OrganizationName || defaults.OrganizationName,
          email: item.Email || defaults.Email,
          validDays: item.ValidDays || defaults.ValidDays,
          renewThresholdDays: item.RenewThresholdDays || defaults.RenewThresholdDays,
          authority: item.CACertName || defaults.CACertName,
          domains: item.DNSNames || [],
          ips: item.IPs || [],
        }));

        if (authorities.some((a, i) => authorities.some((b, j) => j !== i && sameName(a.name, b.name)))) {
          throw new Error("Názvy certifikačních autorit musí být jedinečné.");
        }
        if (!window.confirm(`Importovat konfiguraci z „${file.name}“? Aktuální certifikáty, autority a nastavení budou nahrazeny.`)) return;

        localStorage.setItem(AUTHORITIES_KEY, JSON.stringify(authorities));
        localStorage.setItem(CERTIFICATES_KEY, JSON.stringify(certificates));
        authorities.length ? localStorage.setItem(ACTIVE_AUTHORITY_KEY, authorities[0].id) : localStorage.removeItem(ACTIVE_AUTHORITY_KEY);
        localStorage.setItem(CONFIG_SETTINGS_KEY, JSON.stringify({ CertificatesDefaults: defaults, Daemon: daemon }));
        localStorage.removeItem(LEGACY_AUTHORITY_KEY);
        window.alert("JSON konfigurace byla importována.");
        window.location.reload();
      } catch (importErr) {
        console.error("Import JSON konfigurace se nezdařil.", importErr);
        showToast(`Import se nezdařil: ${importErr.message || "soubor nelze zpracovat."}`);
      }
    });

    el("clearAllData")?.addEventListener("click", () => {
      if (!window.confirm("Opravdu chcete smazat všechny certifikáty a certifikační autority? Tuto akci nelze vrátit.")) return;
      localStorage.setItem(AUTHORITIES_KEY, "[]");
      localStorage.setItem(CERTIFICATES_KEY, "[]");
      [ACTIVE_AUTHORITY_KEY, LEGACY_AUTHORITY_KEY, CONFIG_SETTINGS_KEY].forEach((k) => localStorage.removeItem(k));
      window.location.reload();
    });
  });
})();
