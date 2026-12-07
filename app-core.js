(() => {
  "use strict";

  const AUTHORITIES_KEY = "ssl-manager-authorities-v1";
  const ACTIVE_AUTHORITY_KEY = "ssl-manager-active-authority-v1";
  const CERTIFICATES_KEY = "ssl-manager-certificates-v1";
  const CONFIG_SETTINGS_KEY = "ssl-manager-config-settings-v1";
  const LEGACY_AUTHORITY_KEY = "ssl-manager-authority-v1";

  const defaultAuthority = {
    id: "rootca",
    name: "RootCA",
    path: "./pki/CA/",
    organization: "Example Infrastructure",
    email: "pki@example.cz",
    validDays: 3650,
    renewThreshold: 180,
  };

  const defaultAuthorities = [defaultAuthority];

  function readJson(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) : fallback;
    } catch {
      return fallback;
    }
  }

  function getAuthorities() {
    const stored = readJson(AUTHORITIES_KEY, null);
    if (Array.isArray(stored)) return stored;
    const legacy = readJson(LEGACY_AUTHORITY_KEY, null);
    if (legacy && typeof legacy === "object") {
      const migrated = [{ ...defaultAuthority, ...legacy }];
      saveJson(AUTHORITIES_KEY, migrated);
      return migrated;
    }
    return defaultAuthorities;
  }

  function getActiveAuthorityId() {
    const authorities = getAuthorities();
    if (!authorities.length) return null;
    const activeId = readJson(ACTIVE_AUTHORITY_KEY, null);
    return authorities.some((authority) => authority.id === activeId)
      ? activeId
      : authorities[0]?.id || null;
  }

  function getAuthority() {
    const authorities = getAuthorities();
    return authorities.find((authority) => authority.id === getActiveAuthorityId()) || authorities[0];
  }

  function getCertificates() {
    const stored = readJson(CERTIFICATES_KEY, null);
    return Array.isArray(stored) ? stored : [];
  }

  function isValidIP(address) {
    const parts = address.split(".");
    if (parts.length === 4 && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)) {
      return true;
    }
    if (!address.includes(":")) return false;
    try {
      return new URL(`http://[${address}]/`).hostname.startsWith("[");
    } catch {
      return false;
    }
  }

  function isValidDNSName(value) {
    const name = value.startsWith("*.") ? value.slice(2) : value;
    if (!name || name.length > 253 || name.includes("*")) return false;
    return name.split(".").every((label) =>
      label.length > 0 && label.length <= 63 &&
      /^[a-z\d](?:[a-z\d-]*[a-z\d])?$/i.test(label));
  }

  function validateManagedFields(item, label, requirePositiveThreshold = false) {
    const subject = `${label} „${item.name || "bez názvu"}“`;
    if (![item.name, item.path, item.organization, item.email]
      .every((value) => typeof value === "string" && value.trim())) {
      return `${subject} nemá vyplněný název, cestu, organizaci nebo e-mail.`;
    }
    if (!Number.isInteger(item.validDays) || item.validDays <= 0 ||
      !Number.isInteger(item.renewThresholdDays) ||
      (requirePositiveThreshold && item.renewThresholdDays <= 0) ||
      item.validDays < item.renewThresholdDays) {
      return `${subject} má neplatnou platnost nebo práh obnovy.`;
    }
    return "";
  }

  function validateSubjectNames(item, label) {
    const subject = `${label} „${item.name || "bez názvu"}“`;
    if (item.ips !== undefined && (!Array.isArray(item.ips) ||
      item.ips.some((ip) => typeof ip !== "string"))) {
      return `${subject} má IPs v nesprávném formátu.`;
    }
    const invalidIP = (item.ips || []).find((ip) => !isValidIP(ip));
    if (item.domains !== undefined && (!Array.isArray(item.domains) ||
      item.domains.some((name) => typeof name !== "string"))) {
      return `${subject} má DNSNames v nesprávném formátu.`;
    }
    if (invalidIP) return `${subject} obsahuje neplatnou IP adresu „${invalidIP}“.`;
    const invalidDNS = (item.domains || []).find((name) => !isValidDNSName(name));
    if (invalidDNS) return `${subject} obsahuje neplatný DNS název „${invalidDNS}“.`;
    return "";
  }

  function defaultConfigSettings() {
    const authority = getAuthority();
    return {
      CertificatesDefaults: {
        ValidDays: 365,
        RenewThresholdDays: 30,
        OrganizationName: authority?.organization || "Managed SSL Certificates",
        Email: authority?.email || "admin@example.com",
        CACertName: authority?.name || "",
      },
      Daemon: { RenewIntervalDays: 7, NotificationWebhooks: [], LiveConfigReload: "" },
    };
  }

  function getConfigSettings() {
    const defaults = defaultConfigSettings();
    const stored = readJson(CONFIG_SETTINGS_KEY, null);
    if (!stored || typeof stored !== "object" || Array.isArray(stored)) return defaults;
    return {
      CertificatesDefaults: {
        ...defaults.CertificatesDefaults,
        ...(stored.CertificatesDefaults || {}),
      },
      Daemon: {
        ...defaults.Daemon,
        ...(stored.Daemon || {}),
        NotificationWebhooks: Array.isArray(stored.Daemon?.NotificationWebhooks)
          ? stored.Daemon.NotificationWebhooks.map((webhook) => {
            if (typeof webhook === "string") {
              return { Name: "", Url: webhook, PostData: {}, NotifyFail: false, NotifySuccess: false };
            }
            if (!webhook || typeof webhook !== "object" || Array.isArray(webhook)) {
              return { Name: "", Url: "", PostData: {}, NotifyFail: false, NotifySuccess: false };
            }
            const postData = webhook.PostData && typeof webhook.PostData === "object" && !Array.isArray(webhook.PostData)
              ? Object.fromEntries(Object.entries(webhook.PostData).map(([key, value]) => [key, String(value)]))
              : {};
            return {
              Name: String(webhook.Name || ""),
              Url: String(webhook.Url || ""),
              PostData: postData,
              NotifyFail: Boolean(webhook.NotifyFail),
              NotifySuccess: Boolean(webhook.NotifySuccess),
            };
          })
          : defaults.Daemon.NotificationWebhooks,
      },
    };
  }

  function saveJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function fillFields(container, values) {
    for (const [name, value] of Object.entries(values)) {
      const field = container.querySelector(`[name="${name}"]`);
      if (field) field.type === "checkbox" ? field.checked = Boolean(value) : field.value = value ?? "";
    }
  }

  function cloneTemplate(id) {
    return document.getElementById(id).content.firstElementChild.cloneNode(true);
  }

  function showToast(message) {
    let toast = document.getElementById("appToast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "appToast";
      toast.className = "app-toast";
      toast.setAttribute("role", "status");
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add("visible");
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => toast.classList.remove("visible"), 2400);
  }

  function buildConfiguration() {
    const authorities = getAuthorities();
    const authority = authorities[0];
    const certificates = getCertificates();
    const storedSettings = getConfigSettings();
    const settings = {
      ...storedSettings,
      CertificatesDefaults: {
        ...storedSettings.CertificatesDefaults,
        CACertName: authorities.some((item) => item.name === storedSettings.CertificatesDefaults.CACertName)
          ? storedSettings.CertificatesDefaults.CACertName
          : authority?.name || "",
      },
    };
    return {
      CACertificates: authorities.map((item) => ({
        ...(item.cliFields || {}),
        Name: item.name,
        Path: item.path,
        OrganizationName: item.organization,
        Email: item.email,
        ValidDays: item.validDays,
        RenewThresholdDays: item.renewThreshold,
      })),
      CertificatesDefaults: settings.CertificatesDefaults,
      Certificates: certificates.map((item) => {
        const signingAuthority = authorities.find((entry) => entry.name === item.authority) || authority;
        return {
          ...(item.cliFields || {}),
          Name: item.name,
          DNSNames: item.domains,
          IPs: item.ips,
          Path: item.path,
          OrganizationName: item.organization || settings.CertificatesDefaults.OrganizationName,
          Email: item.email || settings.CertificatesDefaults.Email,
          ValidDays: item.validDays,
          RenewThresholdDays: item.renewThresholdDays || settings.CertificatesDefaults.RenewThresholdDays,
          CACertName: signingAuthority?.name || "",
        };
      }),
      Daemon: settings.Daemon,
    };
  }

  function validateConfiguration(configuration) {
    const daemon = configuration.Daemon;
    const defaults = configuration.CertificatesDefaults;
    if (!Number.isInteger(defaults.ValidDays) || !Number.isInteger(defaults.RenewThresholdDays) ||
      ![defaults.OrganizationName, defaults.Email, defaults.CACertName]
        .every((value) => typeof value === "string")) {
      return "CertificatesDefaults obsahuje hodnotu v nesprávném formátu.";
    }
    if (!Number.isInteger(daemon.RenewIntervalDays) || daemon.RenewIntervalDays <= 0) {
      return "Daemon.RenewIntervalDays musí být kladné celé číslo.";
    }
    if (!Array.isArray(daemon.NotificationWebhooks)) {
      return "Daemon.NotificationWebhooks musí být pole.";
    }
    if (typeof daemon.LiveConfigReload !== "string") {
      return "Daemon.LiveConfigReload musí být text.";
    }
    for (const webhook of daemon.NotificationWebhooks) {
      if (typeof webhook.Name !== "string" || !webhook.Name.trim() || typeof webhook.Url !== "string" ||
        typeof webhook.NotifyFail !== "boolean" || typeof webhook.NotifySuccess !== "boolean" ||
        !webhook.PostData || typeof webhook.PostData !== "object" || Array.isArray(webhook.PostData) ||
        Object.values(webhook.PostData).some((value) => typeof value !== "string")) {
        return `Webhook „${webhook.Name || "bez názvu"}“ má hodnotu v nesprávném formátu.`;
      }
      try {
        const url = new URL(webhook.Url);
        if (!["http:", "https:"].includes(url.protocol)) throw new Error("Nepodporovaný protokol.");
      } catch {
        return `Webhook „${webhook.Name}“ musí mít platnou HTTP nebo HTTPS URL.`;
      }
    }

    const records = [
      [configuration.CACertificates, "CA"],
      [configuration.Certificates, "Certifikát"],
    ];
    for (const [items, label] of records) {
      for (const certificate of items) {
        const fields = {
          name: certificate.Name,
          path: certificate.Path,
          organization: certificate.OrganizationName,
          email: certificate.Email,
          validDays: certificate.ValidDays,
          renewThresholdDays: certificate.RenewThresholdDays,
        };
        const fieldsError = validateManagedFields(fields, label);
        if (fieldsError) return fieldsError;
        if (label === "CA") continue;

        const namesError = validateSubjectNames({
          ...fields,
          ips: certificate.IPs,
          domains: certificate.DNSNames,
        }, label);
        if (namesError) return namesError;
        if (!configuration.CACertificates.some((authority) => authority.Name === certificate.CACertName)) {
          return `Certifikát „${certificate.Name}“ odkazuje na neexistující CA „${certificate.CACertName}“.`;
        }
      }
    }

    return "";
  }

  window.SslManager = {
    AUTHORITIES_KEY,
    ACTIVE_AUTHORITY_KEY,
    CERTIFICATES_KEY,
    CONFIG_SETTINGS_KEY,
    LEGACY_AUTHORITY_KEY,
    defaultAuthority,
    defaultAuthorities,
    readJson,
    getAuthorities,
    getActiveAuthorityId,
    getAuthority,
    getCertificates,
    isValidIP,
    isValidDNSName,
    validateManagedFields,
    validateSubjectNames,
    defaultConfigSettings,
    getConfigSettings,
    saveJson,
    fillFields,
    cloneTemplate,
    showToast,
    buildConfiguration,
    validateConfiguration,
    initializers: [],
  };
})();
