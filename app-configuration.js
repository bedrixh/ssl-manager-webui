(() => {
  "use strict";
  const { AUTHORITIES_KEY, ACTIVE_AUTHORITY_KEY, CERTIFICATES_KEY, CONFIG_SETTINGS_KEY, LEGACY_AUTHORITY_KEY, defaultConfigSettings, readJson, getCertificates, buildConfiguration, validateConfiguration, saveJson, showToast } = window.SslManager;

  function setupConfigurationPage() {
    const code = document.querySelector(".code-card pre code");
    if (!code) return;
    const copy = document.getElementById("copyConfig");
    const download = document.getElementById("downloadConfig");
    const error = document.getElementById("configurationError");
    const importButton = document.getElementById("importConfig");
    const configFile = document.getElementById("configFile");

    function refreshConfiguration() {
      const configuration = buildConfiguration();
      const validationError = validateConfiguration(configuration);
      document.getElementById("configurationAuthorityCount").textContent =
        `${configuration.CACertificates.length} ${configuration.CACertificates.length === 1 ? "položka" : "položek"}`;
      document.getElementById("configurationCertificateCount").textContent =
        `${configuration.Certificates.length} ${configuration.Certificates.length === 1 ? "položka" : "položek"}`;
      document.getElementById("configurationRenewInterval").textContent =
        `${configuration.Daemon.RenewIntervalDays} ${configuration.Daemon.RenewIntervalDays === 1 ? "den" : "dní"}`;
      error.textContent = validationError;
      error.hidden = !validationError;
      code.textContent = validationError ? "" : JSON.stringify(configuration, null, 2);
      copy.disabled = Boolean(validationError);
      download.disabled = Boolean(validationError);
      return !validationError;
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
      const blob = new Blob([code.textContent], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "ssl-manager.json";
      link.click();
      URL.revokeObjectURL(url);
      showToast("JSON konfigurace byla stažena.");
    });

    importButton?.addEventListener("click", () => configFile?.click());
    configFile?.addEventListener("change", async () => {
      const file = configFile.files?.[0];
      configFile.value = "";
      if (!file) return;

      try {
        const parsed = JSON.parse(await file.text());
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("Kořen JSON konfigurace musí být objekt.");
        }
        const isObject = (value) => value && typeof value === "object" && !Array.isArray(value);
        const rawDefaults = parsed.CertificatesDefaults ?? {};
        const rawDaemon = parsed.Daemon;
        const rawAuthorities = parsed.CACertificates ?? parsed.CACertificate ?? [];
        const rawCertificates = parsed.Certificates ?? parsed.Certificate ?? [];
        if (!isObject(rawDefaults) || !isObject(rawDaemon) ||
          !Array.isArray(rawAuthorities) || !Array.isArray(rawCertificates)) {
          throw new Error("Konfigurace musí obsahovat objekty CertificatesDefaults a Daemon a pole CACertificates a Certificates.");
        }

        const settingsFallback = defaultConfigSettings();
        const firstAuthorityName = rawAuthorities.find((item) =>
          isObject(item) && typeof item.Name === "string")?.Name || "";
        const defaults = {
          ...settingsFallback.CertificatesDefaults,
          ...rawDefaults,
        };
        if (typeof rawDefaults.CACertName !== "string" || !rawDefaults.CACertName) {
          defaults.CACertName = firstAuthorityName;
        }
        const { NotificationWebhook: singularWebhooks, ...daemonFields } = rawDaemon;
        const daemon = {
          ...settingsFallback.Daemon,
          ...daemonFields,
          NotificationWebhooks: rawDaemon.NotificationWebhooks ?? singularWebhooks ?? [],
          LiveConfigReload: rawDaemon.LiveConfigReload ?? "",
        };
        if (Array.isArray(daemon.NotificationWebhooks)) {
          daemon.NotificationWebhooks = daemon.NotificationWebhooks.map((webhook) =>
            isObject(webhook) && webhook.PostData == null ? { ...webhook, PostData: {} } : webhook);
        }

        const stringFields = [
          "Name", "Path", "UserOwner", "GroupOwner", "CACertName", "OrganizationName", "Email",
        ];
        const unsignedFields = ["KeyPermissions", "CertPermissions"];
        const checkCertificateFields = (item, label) => {
          if (!isObject(item)) throw new Error(`${label} musí být objekt.`);
          for (const key of stringFields) {
            if (item[key] !== undefined && typeof item[key] !== "string") {
              throw new Error(`${label}: pole ${key} musí být text.`);
            }
          }
          for (const key of unsignedFields) {
            if (item[key] !== undefined &&
              (!Number.isInteger(item[key]) || item[key] < 0 || item[key] > 4294967295)) {
              throw new Error(`${label}: pole ${key} musí být celé číslo uint32.`);
            }
          }
          for (const key of ["IPs", "DNSNames"]) {
            if (item[key] !== undefined &&
              (!Array.isArray(item[key]) || item[key].some((value) => typeof value !== "string"))) {
              throw new Error(`${label}: pole ${key} musí být seznam textových hodnot.`);
            }
          }
        };
        checkCertificateFields(defaults, "CertificatesDefaults");
        rawAuthorities.forEach((item, index) => checkCertificateFields(item, `CACertificates[${index}]`));
        rawCertificates.forEach((item, index) => checkCertificateFields(item, `Certificates[${index}]`));
        if (!Array.isArray(daemon.NotificationWebhooks) || daemon.NotificationWebhooks.some((webhook) =>
          !isObject(webhook) || typeof webhook.Name !== "string" || typeof webhook.Url !== "string" ||
          typeof webhook.NotifyFail !== "boolean" || typeof webhook.NotifySuccess !== "boolean" ||
          !isObject(webhook.PostData) ||
          Object.values(webhook.PostData).some((value) => typeof value !== "string"))) {
          throw new Error("Daemon.NotificationWebhooks obsahuje neplatný objekt.");
        }

        const authorities = rawAuthorities.map((item, index) => {
          const knownFields = new Set([
            "Name", "Path", "OrganizationName", "Email", "ValidDays", "RenewThresholdDays",
          ]);
          return {
            id: `import-ca-${Date.now()}-${index}`,
            name: item.Name || "",
            path: item.Path || "",
            organization: item.OrganizationName || "",
            email: item.Email || "",
            validDays: item.ValidDays,
            renewThreshold: item.RenewThresholdDays,
            cliFields: Object.fromEntries(Object.entries(item).filter(([key]) => !knownFields.has(key))),
          };
        });
        const certificates = rawCertificates.map((item, index) => {
          const knownFields = new Set([
            "Name", "Path", "CACertName", "OrganizationName", "Email", "IPs", "DNSNames",
            "ValidDays", "RenewThresholdDays",
          ]);
          return {
            id: `import-cert-${Date.now()}-${index}`,
            name: item.Name || "",
            path: item.Path || "",
            organization: item.OrganizationName || defaults.OrganizationName,
            email: item.Email || defaults.Email,
            validDays: item.ValidDays || defaults.ValidDays,
            renewThresholdDays: item.RenewThresholdDays || defaults.RenewThresholdDays,
            authority: item.CACertName || defaults.CACertName,
            domains: item.DNSNames || [],
            ips: item.IPs || [],
            cliFields: Object.fromEntries(Object.entries(item).filter(([key]) => !knownFields.has(key))),
          };
        });
        const normalized = {
          CACertificates: rawAuthorities,
          CertificatesDefaults: defaults,
          Certificates: certificates.map((item) => ({
            ...item.cliFields,
            Name: item.name,
            Path: item.path,
            OrganizationName: item.organization,
            Email: item.email,
            ValidDays: item.validDays,
            RenewThresholdDays: item.renewThresholdDays,
            CACertName: item.authority,
            DNSNames: item.domains,
            IPs: item.ips,
          })),
          Daemon: daemon,
        };
        const validationError = validateConfiguration(normalized);
        if (validationError) throw new Error(validationError);
        if (authorities.some((authority, index) => authorities.some((other, otherIndex) =>
          otherIndex !== index && other.name.toLocaleLowerCase("cs-CZ") === authority.name.toLocaleLowerCase("cs-CZ")))) {
          throw new Error("Názvy certifikačních autorit musí být jedinečné.");
        }
        if (!window.confirm(
          `Importovat konfiguraci z „${file.name}“? Aktuální certifikáty, autority a nastavení budou nahrazeny.`
        )) return;

        const previousValues = new Map(
          [AUTHORITIES_KEY, CERTIFICATES_KEY, ACTIVE_AUTHORITY_KEY, CONFIG_SETTINGS_KEY, LEGACY_AUTHORITY_KEY]
            .map((key) => [key, localStorage.getItem(key)])
        );
        try {
          localStorage.setItem(AUTHORITIES_KEY, JSON.stringify(authorities));
          localStorage.setItem(CERTIFICATES_KEY, JSON.stringify(certificates));
          if (authorities.length) localStorage.setItem(ACTIVE_AUTHORITY_KEY, authorities[0].id);
          else localStorage.removeItem(ACTIVE_AUTHORITY_KEY);
          localStorage.setItem(CONFIG_SETTINGS_KEY, JSON.stringify({
            CertificatesDefaults: defaults,
            Daemon: daemon,
          }));
          localStorage.removeItem(LEGACY_AUTHORITY_KEY);
        } catch (storageError) {
          for (const [key, value] of previousValues) {
            if (value === null) localStorage.removeItem(key);
            else localStorage.setItem(key, value);
          }
          throw storageError;
        }
        window.alert("JSON konfigurace byla importována.");
        window.location.reload();
      } catch (importError) {
        console.error("Import JSON konfigurace se nezdařil.", importError);
        showToast(`Import se nezdařil: ${importError.message || "soubor nelze zpracovat."}`);
      }
    });

    document.getElementById("clearAllData")?.addEventListener("click", () => {
      const confirmed = window.confirm(
        "Opravdu chcete smazat všechny certifikáty a certifikační autority? Tuto akci nelze vrátit."
      );
      if (!confirmed) return;
      try {
        localStorage.setItem(AUTHORITIES_KEY, "[]");
        localStorage.setItem(CERTIFICATES_KEY, "[]");
        localStorage.removeItem(ACTIVE_AUTHORITY_KEY);
        localStorage.removeItem(LEGACY_AUTHORITY_KEY);
        localStorage.removeItem(CONFIG_SETTINGS_KEY);
        window.location.reload();
      } catch (error) {
        console.error("Vymazání konfigurace se nezdařilo.", error);
        showToast("Všechna nastavení se nepodařilo smazat.");
      }
    });
  }
  window.SslManager.initializers.push(setupConfigurationPage);
})();
