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

  const el = (id) => document.getElementById(id);
  const txt = (id, value) => { const node = el(id); if (node) node.textContent = value; };
  const isObj = (v) => Boolean(v && typeof v === "object" && !Array.isArray(v));
  const sameName = (a, b) => a.trim().toLocaleLowerCase("cs-CZ") === b.trim().toLocaleLowerCase("cs-CZ");
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const cloneTemplate = (id) => el(id).content.firstElementChild.cloneNode(true);
  const saveJson = (key, value) => localStorage.setItem(key, JSON.stringify(value));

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
    if (isObj(legacy)) {
      const migrated = [{ ...defaultAuthority, ...legacy }];
      saveJson(AUTHORITIES_KEY, migrated);
      return migrated;
    }
    return defaultAuthorities;
  }

  function getActiveAuthorityId() {
    const authorities = getAuthorities();
    const activeId = readJson(ACTIVE_AUTHORITY_KEY, null);
    return authorities.some((a) => a.id === activeId) ? activeId : authorities[0]?.id || null;
  }

  function getAuthority() {
    const authorities = getAuthorities();
    return authorities.find((a) => a.id === getActiveAuthorityId()) || authorities[0];
  }

  function getCertificates() {
    const stored = readJson(CERTIFICATES_KEY, null);
    return Array.isArray(stored) ? stored : [];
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
    if (!isObj(stored)) return defaults;
    const hooks = stored.Daemon?.NotificationWebhooks;
    return {
      CertificatesDefaults: { ...defaults.CertificatesDefaults, ...(stored.CertificatesDefaults || {}) },
      Daemon: {
        ...defaults.Daemon,
        ...(stored.Daemon || {}),
        NotificationWebhooks: Array.isArray(hooks)
          ? hooks.map((w) => (typeof w === "string"
            ? { Name: "", Url: w, PostData: {}, NotifyFail: false, NotifySuccess: false }
            : { Name: String(w?.Name || ""), Url: String(w?.Url || ""), PostData: isObj(w?.PostData) ? w.PostData : {}, NotifyFail: Boolean(w?.NotifyFail), NotifySuccess: Boolean(w?.NotifySuccess) }))
          : defaults.Daemon.NotificationWebhooks,
      },
    };
  }

  function fillFields(container, values) {
    for (const [name, value] of Object.entries(values)) {
      const field = container.querySelector(`[name="${name}"]`);
      if (field) field.type === "checkbox" ? (field.checked = Boolean(value)) : (field.value = value ?? "");
    }
  }

  function fillSelect(select, names, selected, emptyLabel) {
    if (!select) return;
    if (!names.length && emptyLabel) {
      select.replaceChildren(new Option(emptyLabel, ""));
      select.disabled = true;
      select.required = false;
      return;
    }
    select.replaceChildren(...names.map((n) => new Option(n, n)));
    select.value = names.includes(selected) ? selected : names[0] || "";
  }

  function showToast(message) {
    let toast = el("appToast");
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
    const stored = getConfigSettings();
    const defs = {
      ...stored.CertificatesDefaults,
      CACertName: authorities.some((a) => a.name === stored.CertificatesDefaults.CACertName)
        ? stored.CertificatesDefaults.CACertName
        : authority?.name || "",
    };
    return {
      CACertificates: authorities.map((a) => ({
        ...(a.cliFields || {}),
        Name: a.name,
        Path: a.path,
        OrganizationName: a.organization,
        Email: a.email,
        ValidDays: a.validDays,
        RenewThresholdDays: a.renewThreshold,
      })),
      CertificatesDefaults: defs,
      Certificates: getCertificates().map((c) => ({
        ...(c.cliFields || {}),
        Name: c.name,
        DNSNames: c.domains,
        IPs: c.ips,
        Path: c.path,
        OrganizationName: c.organization || defs.OrganizationName,
        Email: c.email || defs.Email,
        ValidDays: c.validDays,
        RenewThresholdDays: c.renewThresholdDays || defs.RenewThresholdDays,
        CACertName: (authorities.find((a) => a.name === c.authority) || authority)?.name || "",
      })),
      Daemon: stored.Daemon,
    };
  }

  window.SslManager = {
    AUTHORITIES_KEY, ACTIVE_AUTHORITY_KEY, CERTIFICATES_KEY, CONFIG_SETTINGS_KEY, LEGACY_AUTHORITY_KEY,
    defaultAuthority, defaultAuthorities, el, txt, isObj, sameName, plural,
    readJson, saveJson, getAuthorities, getActiveAuthorityId, getAuthority, getCertificates,
    defaultConfigSettings, getConfigSettings, fillFields, fillSelect, cloneTemplate, showToast,
    buildConfiguration, initializers: [],
  };
})();
