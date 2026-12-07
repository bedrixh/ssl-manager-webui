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

  function setupHomePage() {
    const certificateCount = document.getElementById("homeCertificateCount");
    if (!certificateCount) return;
    const certificates = getCertificates();
    const authorities = getAuthorities();
    const settings = getConfigSettings();
    certificateCount.textContent = String(certificates.length);
    document.getElementById("homeCertificateStatus").textContent = certificates.length
      ? `${certificates.length} uložených konfigurací`
      : "Zatím žádné certifikáty";
    document.getElementById("homeManagedStatus").textContent = certificates.length
      ? `Stav: ${certificates.length} ${certificates.length === 1 ? "certifikát" : "certifikátů"}`
      : "Stav: bez certifikátů";
    document.getElementById("homeAuthorityCount").textContent = String(authorities.length);
    document.getElementById("homeAuthorityStatus").textContent = authorities.length
      ? "Certifikační autority jsou nastaveny"
      : "Bez certifikační autority";
    document.getElementById("homeRenewInterval").textContent =
      `${settings.Daemon.RenewIntervalDays} ${settings.Daemon.RenewIntervalDays === 1 ? "den" : "dní"}`;
    document.getElementById("homeExportStatus").textContent =
      validateConfiguration(buildConfiguration()) ? "Konfigurace vyžaduje doplnění" : "Konfigurace je připravena";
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

  function setupGlobalSettingsPage() {
      const form = document.getElementById("globalSettingsForm");
      if (!form) return;

      const settings = getConfigSettings();
      const defaults = settings.CertificatesDefaults;
      const authoritySelect = form.elements.caCertName;
      const authorities = getAuthorities();
      authoritySelect.replaceChildren(...authorities.map((authority) => {
        const option = document.createElement("option");
        option.value = authority.name;
        option.textContent = authority.name;
        return option;
      }));
      if (authorities.length) {
        authoritySelect.value = authorities.some((authority) => authority.name === defaults.CACertName)
          ? defaults.CACertName
          : authorities[0].name;
      } else {
        const option = document.createElement("option");
        option.value = "";
        option.textContent = "Nejprve přidejte certifikační autoritu";
        authoritySelect.appendChild(option);
        authoritySelect.disabled = true;
        authoritySelect.required = false;
      }

      form.elements.validDays.value = defaults.ValidDays;
      form.elements.renewThresholdDays.value = defaults.RenewThresholdDays;
      form.elements.organizationName.value = defaults.OrganizationName;
      form.elements.email.value = defaults.Email;
      form.elements.renewIntervalDays.value = settings.Daemon.RenewIntervalDays;
      form.elements.liveConfigReload.value = settings.Daemon.LiveConfigReload || "";
      const webhookList = document.getElementById("webhookList");
      const emptyWebhooks = document.getElementById("emptyWebhooks");

      function renderWebhooks() {
        const webhooks = getConfigSettings().Daemon.NotificationWebhooks;
        webhookList.replaceChildren(...webhooks.map(createWebhookCard));
        emptyWebhooks.hidden = webhooks.length > 0;
      }

      function createWebhookCard(webhook, index) {
        const card = document.createElement("article");
        card.className = "webhook-card";
        card.innerHTML = `
          <div class="webhook-card-header">
            <strong>Webhook ${index + 1}</strong>
            <button class="button button-secondary remove-webhook" type="button">Odebrat</button>
          </div>
          <div class="form-grid">
            <label class="field"><span>Název</span><input name="webhookName" required maxlength="100"></label>
            <label class="field"><span>URL adresa</span><input name="webhookUrl" type="url" required placeholder="https://example.cz/webhook"></label>
            <label class="field field-full"><span>PostData (JSON objekt)</span><textarea name="webhookPostData" rows="3" spellcheck="false"></textarea><small>PostData může obsahovat proměnné ssl-manageru, například <code>{"text":"ssl-manager %status% - %message%"}</code>. Hodnoty musí být textové řetězce.</small></label>
          </div>
          <div class="webhook-options">
            <label><input name="notifyFail" type="checkbox"> Odeslat při neúspěchu</label>
            <label><input name="notifySuccess" type="checkbox"> Odeslat při úspěchu</label>
          </div>`;
        card.querySelector('[name="webhookName"]').value = webhook.Name;
        card.querySelector('[name="webhookUrl"]').value = webhook.Url;
        card.querySelector('[name="webhookPostData"]').value = JSON.stringify(webhook.PostData, null, 2);
        card.querySelector('[name="notifyFail"]').checked = webhook.NotifyFail;
        card.querySelector('[name="notifySuccess"]').checked = webhook.NotifySuccess;
        return card;
      }

      renderWebhooks();
      document.getElementById("addWebhook").addEventListener("click", () => {
        const card = createWebhookCard({
          Name: "",
          Url: "",
          PostData: {},
          NotifyFail: true,
          NotifySuccess: false,
        }, webhookList.children.length);
        webhookList.appendChild(card);
        emptyWebhooks.hidden = true;
        card.querySelector('[name="webhookName"]').focus();
      });
      webhookList.addEventListener("click", (event) => {
        if (!event.target.closest(".remove-webhook")) return;
        event.target.closest(".webhook-card").remove();
        Array.from(webhookList.children).forEach((card, index) => {
          card.querySelector(".webhook-card-header strong").textContent = `Webhook ${index + 1}`;
        });
        emptyWebhooks.hidden = webhookList.children.length > 0;
      });

      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const error = document.getElementById("globalSettingsError");
        error.hidden = true;
        if (!form.reportValidity()) return;

        const webhooks = [];
        for (const card of webhookList.querySelectorAll(".webhook-card")) {
          let url;
          let postData;
          try {
            url = new URL(card.querySelector('[name="webhookUrl"]').value.trim());
            postData = JSON.parse(card.querySelector('[name="webhookPostData"]').value || "{}");
            if (!postData || typeof postData !== "object" || Array.isArray(postData) ||
              Object.values(postData).some((value) => typeof value !== "string")) {
              throw new Error("PostData musí být JSON objekt s textovými hodnotami.");
            }
            if (!["http:", "https:"].includes(url.protocol)) throw new Error("Nepodporovaný protokol.");
          } catch {
            error.textContent = `Webhook ${webhooks.length + 1} obsahuje neplatnou URL nebo PostData.`;
            error.hidden = false;
            return;
          }
          webhooks.push({
            Name: card.querySelector('[name="webhookName"]').value.trim(),
            Url: url.toString(),
            PostData: postData,
            NotifyFail: card.querySelector('[name="notifyFail"]').checked,
            NotifySuccess: card.querySelector('[name="notifySuccess"]').checked,
          });
        }
        if (Number(form.elements.renewThresholdDays.value) > Number(form.elements.validDays.value)) {
          error.textContent = "Výchozí práh obnovy nesmí být delší než výchozí platnost certifikátu.";
          error.hidden = false;
          return;
        }

        saveJson(CONFIG_SETTINGS_KEY, {
          ...getConfigSettings(),
          CertificatesDefaults: {
            ...getConfigSettings().CertificatesDefaults,
            ValidDays: Number(form.elements.validDays.value),
            RenewThresholdDays: Number(form.elements.renewThresholdDays.value),
            OrganizationName: form.elements.organizationName.value.trim(),
            Email: form.elements.email.value.trim(),
            CACertName: authoritySelect.value,
          },
          Daemon: {
            ...getConfigSettings().Daemon,
            RenewIntervalDays: Number(form.elements.renewIntervalDays.value),
            NotificationWebhooks: webhooks,
            LiveConfigReload: form.elements.liveConfigReload.value.trim(),
          },
        });
        showToast("Výchozí hodnoty a nastavení daemonu byla uložena.");
      });
  }

  function setupAuthorityPage() {
    const grid = document.getElementById("authorityGrid");
    if (!grid) return;
    let authorities = getAuthorities();
    const emptyState = document.getElementById("emptyAuthorities");

    function updateEmptyState() {
      grid.hidden = authorities.length === 0;
      emptyState.hidden = authorities.length > 0;
    }

    function createAuthorityCard(authority, index) {
      const card = document.createElement("article");
      card.className = "certificate-editor";
      card.dataset.authorityId = authority.id;
      card.dataset.cliFields = JSON.stringify(authority.cliFields || {});
      card.innerHTML = `
        <header>
          <div class="cert-row-icon"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="5"/><path d="m8.5 12-1 9 4.5-2 4.5 2-1-9"/></svg></div>
          <div><span>CERTIFIKAČNÍ AUTORITA ${String(index + 1).padStart(2, "0")}</span><h2></h2></div>
          <span class="status-badge badge-active">Aktivní</span>
        </header>
        <div class="form-grid">
          <label class="field field-full"><span>Název autority</span><input name="name" required></label>
          <label class="field field-full"><span>Umístění certifikátu</span><input name="path" required></label>
          <label class="field"><span>Organizace</span><input name="organization" required></label>
          <label class="field"><span>E-mail správce</span><input name="email" type="email" required></label>
          <label class="field"><span>Platnost (dní)</span><input name="validDays" type="number" min="1" required></label>
          <label class="field"><span>Upozornit před expirací (dní)</span><input name="renewThreshold" type="number" min="1" required></label>
        </div>
        <footer class="editor-actions">
          <button class="button button-primary save-authority" type="button">Uložit</button>
          <button class="button button-secondary delete-authority" type="button">Smazat</button>
        </footer>`;
      card.querySelector("header h2").textContent = authority.name;
      for (const [name, value] of Object.entries(authority)) {
        const field = card.querySelector(`[name="${name}"]`);
        if (field) field.value = value;
      }
      return card;
    }

    function renderAuthorities() {
      grid.replaceChildren(...authorities.map(createAuthorityCard));
      updateEmptyState();
    }

    function readAuthorityCard(card) {
      return {
        id: card.dataset.authorityId,
        name: card.querySelector('[name="name"]').value.trim(),
        path: card.querySelector('[name="path"]').value.trim(),
        organization: card.querySelector('[name="organization"]').value.trim(),
        email: card.querySelector('[name="email"]').value.trim(),
        validDays: Number(card.querySelector('[name="validDays"]').value),
        renewThreshold: Number(card.querySelector('[name="renewThreshold"]').value),
        cliFields: JSON.parse(card.dataset.cliFields || "{}"),
      };
    }

    renderAuthorities();

    grid.addEventListener("click", (event) => {
      const card = event.target.closest(".certificate-editor");
      if (!card) return;

      if (event.target.closest(".save-authority")) {
        const fields = card.querySelectorAll("input");
        for (const field of fields) {
          if (!field.reportValidity()) return;
        }
        const next = readAuthorityCard(card);
        if (![next.name, next.path, next.organization, next.email].every(Boolean)) {
          showToast("Vyplňte název, umístění, organizaci a e-mail CA.");
          return;
        }
        if (!Number.isInteger(next.validDays) || next.validDays < 1 ||
          !Number.isInteger(next.renewThreshold) || next.renewThreshold < 1) {
          showToast("Platnost a práh obnovy CA musí být kladná celá čísla.");
          return;
        }
        if (next.renewThreshold > next.validDays) {
          showToast("Upozornění na obnovu nesmí být delší než platnost CA.");
          return;
        }
        if (authorities.some((authority) => authority.id !== next.id &&
          authority.name.toLocaleLowerCase("cs-CZ") === next.name.toLocaleLowerCase("cs-CZ"))) {
          showToast("Autorita s tímto názvem již existuje.");
          return;
        }
        const previous = authorities.find((authority) => authority.id === next.id);
        authorities = authorities.map((authority) => authority.id === next.id
          ? { ...next, cliFields: previous?.cliFields || {} }
          : authority);
        saveJson(AUTHORITIES_KEY, authorities);
        if (previous && previous.name !== next.name) {
          const certificates = getCertificates().map((certificate) =>
            certificate.authority === previous.name ? { ...certificate, authority: next.name } : certificate);
          saveJson(CERTIFICATES_KEY, certificates);
        }
        card.querySelector("header h2").textContent = next.name;
        showToast(`Certifikační autorita „${next.name}“ byla uložena.`);
      }

      if (event.target.closest(".delete-authority")) {
        const authority = authorities.find((item) => item.id === card.dataset.authorityId);
        if (!authority) return;
        if (getCertificates().some((certificate) => certificate.authority === authority.name)) {
          showToast("Tuto CA používá certifikát. Nejprve mu přiřaďte jinou autoritu.");
          return;
        }
        if (!window.confirm(`Opravdu chcete smazat CA „${authority.name}“?`)) return;
        if (authorities.length === 1) {
          showToast("V konfiguraci musí zůstat alespoň jedna certifikační autorita.");
          return;
        }
        authorities = authorities.filter((item) => item.id !== authority.id);
        saveJson(AUTHORITIES_KEY, authorities);
        if (readJson(ACTIVE_AUTHORITY_KEY, null) === authority.id) {
          saveJson(ACTIVE_AUTHORITY_KEY, authorities[0].id);
        }
        card.remove();
        updateEmptyState();
        grid.querySelectorAll(".certificate-editor").forEach((item, index) => {
          item.querySelector("header div:nth-child(2) span").textContent =
            `CERTIFIKAČNÍ AUTORITA ${String(index + 1).padStart(2, "0")}`;
        });
        showToast(`Certifikační autorita „${authority.name}“ byla smazána.`);
      }
    });

    document.getElementById("addAuthorityButton")?.addEventListener("click", () => {
      const name = window.prompt("Zadejte název nové certifikační autority:", "RootCA-2");
      if (!name || !name.trim()) return;
      if (authorities.some((authority) => authority.name.toLocaleLowerCase("cs-CZ") === name.trim().toLocaleLowerCase("cs-CZ"))) {
        showToast("Autorita s tímto názvem již existuje.");
        return;
      }
      const authority = {
        ...defaultAuthority,
        id: `ca-${Date.now()}`,
        name: name.trim(),
      };
      authorities.push(authority);
      saveJson(AUTHORITIES_KEY, authorities);
      grid.appendChild(createAuthorityCard(authority, authorities.length - 1));
      updateEmptyState();
      showToast(`Certifikační autorita „${authority.name}“ byla přidána.`);
    });
    document.getElementById("emptyAddAuthority")?.addEventListener("click", () => {
      document.getElementById("addAuthorityButton").click();
    });
  }

  function certificateFromCard(card) {
    const values = card.querySelectorAll("[name]");
    const data = {
      id: card.dataset.certificateId,
      domains: [],
      ips: [],
      cliFields: JSON.parse(card.dataset.cliFields || "{}"),
    };
    values.forEach((field) => {
      if (field.name === "domains") data.domains = field.value.split("\n").map((item) => item.trim()).filter(Boolean);
      else if (field.name === "ips") data.ips = field.value.split(",").map((item) => item.trim()).filter(Boolean);
      else if (field.name === "validDays" || field.name === "renewThresholdDays") {
        data[field.name] = Number(field.value);
      }
      else data[field.name] = field.value.trim();
    });
    return data;
  }

  function saveCertificates() {
    const cards = document.querySelectorAll(".certificate-editor");
    const certificates = Array.from(cards)
      .filter((card) => card.dataset.saved === "true")
      .map(certificateFromCard)
      .filter((item) => item.name);
    saveJson(CERTIFICATES_KEY, certificates);
  }

  function createCertificateCard(certificate, index, saved = true) {
    const card = document.createElement("article");
    card.className = "certificate-editor";
    card.dataset.certificateId = certificate.id;
    card.dataset.saved = String(saved);
    card.dataset.cliFields = JSON.stringify(certificate.cliFields || {});
    card.innerHTML = `
      <header>
        <div class="cert-row-icon"><svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v12H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M14 3v5h5"/></svg></div>
        <div><span>KONFIGURACE ${String(index + 1).padStart(2, "0")}</span><h2></h2></div>
        <span class="status-badge badge-active">Aktivní</span>
      </header>
      <div class="form-grid">
        <label class="field field-full"><span>Název certifikátu</span><input name="name"></label>
        <label class="field field-full"><span>Domény (DNS)</span><textarea name="domains" rows="2"></textarea></label>
        <label class="field"><span>IP adresy</span><input name="ips"></label>
        <label class="field"><span>Umístění</span><input name="path"></label>
        <label class="field"><span>Organizace</span><input name="organization"></label>
        <label class="field"><span>E-mail správce</span><input name="email" type="email"></label>
        <label class="field"><span>Platnost</span><input name="validDays" type="number" min="1"></label>
        <label class="field"><span>Práh obnovy (dní)</span><input name="renewThresholdDays" type="number" min="1"></label>
        <label class="field"><span>Certifikační autorita</span><select name="authority"></select></label>
      </div>
      <footer class="editor-actions">
        <button class="button button-primary save-certificate" type="button">Uložit</button>
        <button class="button button-secondary delete-certificate" type="button">Smazat</button>
      </footer>`;
    card.querySelector("header h2").textContent = certificate.name;
    card.querySelector('[name="name"]').value = certificate.name;
    card.querySelector('[name="domains"]').value = certificate.domains.join("\n");
    card.querySelector('[name="ips"]').value = (certificate.ips || []).join(", ");
    card.querySelector('[name="path"]').value = certificate.path;
    const defaults = getConfigSettings().CertificatesDefaults;
    card.querySelector('[name="organization"]').value = certificate.organization || defaults.OrganizationName;
    card.querySelector('[name="email"]').value = certificate.email || defaults.Email;
    card.querySelector('[name="validDays"]').value = certificate.validDays || defaults.ValidDays;
    card.querySelector('[name="renewThresholdDays"]').value =
      certificate.renewThresholdDays || defaults.RenewThresholdDays;
    fillAuthoritySelect(card.querySelector('[name="authority"]'), certificate.authority);
    return card;
  }

  function fillAuthoritySelect(select, selectedName) {
    if (!select) return;
    const authorities = getAuthorities();
    const selected = authorities.some((authority) => authority.name === selectedName)
      ? selectedName
      : authorities[0]?.name || "RootCA";
    select.replaceChildren(...authorities.map((authority) => {
      const option = document.createElement("option");
      option.value = authority.name;
      option.textContent = authority.name;
      return option;
    }));
    select.value = selected;
  }

  function setupCertificatesPage() {
    const grid = document.getElementById("certificateGrid");
    if (!grid) return;

    const stored = getCertificates();
    grid.replaceChildren(...stored.map((item, index) => createCertificateCard(item, index)));
    const emptyState = document.getElementById("emptyCertificates");
    const emptyTitle = document.getElementById("emptyCertificatesTitle");
    const emptyText = document.getElementById("emptyCertificatesText");
    const emptyAddButton = document.getElementById("emptyAddCertificate");
    const search = document.getElementById("certificateSearch");
    const toolbar = search?.closest(".table-toolbar");
    const countLabel = document.getElementById("certificateCount");
    function updateEmptyState() {
      const cards = Array.from(grid.querySelectorAll(".certificate-editor"));
      const query = search?.value.trim().toLocaleLowerCase("cs-CZ") || "";
      let visibleCount = 0;
      for (const card of cards) {
        const certificate = certificateFromCard(card);
        const searchableText = [
          certificate.name, certificate.path, certificate.organization, certificate.email,
          certificate.authority, ...certificate.domains, ...certificate.ips,
        ].join(" ").toLocaleLowerCase("cs-CZ");
        card.hidden = !searchableText.includes(query);
        if (!card.hidden) visibleCount += 1;
      }
      const totalCount = cards.length;
      grid.hidden = visibleCount === 0;
      emptyState.hidden = visibleCount > 0;
      if (totalCount > 0 && query) {
        emptyTitle.textContent = "Nic nenalezeno";
        emptyText.textContent = `Hledanému výrazu „${search.value.trim()}“ neodpovídá žádný certifikát.`;
        emptyAddButton.hidden = true;
      } else {
        emptyTitle.textContent = "Žádné certifikáty";
        emptyText.textContent = "Zatím nemáte nastavený žádný certifikát. Přidejte první konfiguraci pro službu nebo doménu.";
        emptyAddButton.hidden = false;
      }
      if (toolbar) toolbar.hidden = totalCount === 0;
      countLabel.textContent = query
        ? `${visibleCount}/${totalCount} CERTIFIKÁTŮ`
        : `${totalCount} ${totalCount === 1 ? "CERTIFIKÁT" : "CERTIFIKÁTŮ"}`;
    }
    updateEmptyState();
    grid.querySelectorAll('[name="authority"]').forEach((select) => fillAuthoritySelect(select, select.value));
    search?.addEventListener("input", updateEmptyState);

    grid.addEventListener("click", (event) => {
      const saveButton = event.target.closest(".save-certificate");
      const deleteButton = event.target.closest(".delete-certificate");
      if (saveButton) {
        const card = saveButton.closest(".certificate-editor");
        const certificate = certificateFromCard(card);
        if (!certificate.name || !certificate.path) {
          showToast("Vyplňte název a umístění certifikátu.");
          return;
        }
        if (!Number.isInteger(certificate.validDays) || certificate.validDays < 1) {
          showToast("Platnost certifikátu musí být kladné celé číslo.");
          return;
        }
        if (!Number.isInteger(certificate.renewThresholdDays) || certificate.renewThresholdDays < 1) {
          showToast("Práh obnovy musí být kladné celé číslo.");
          return;
        }
        if (certificate.validDays < certificate.renewThresholdDays) {
          showToast("Platnost certifikátu nesmí být kratší než práh obnovy.");
          return;
        }
        const invalidIP = certificate.ips.find((ip) => !isValidIP(ip));
        if (invalidIP) {
          showToast(`IP adresa „${invalidIP}“ není platná.`);
          return;
        }
        const invalidDNS = certificate.domains.find((domain) => !isValidDNSName(domain));
        if (invalidDNS) {
          showToast(`DNS název „${invalidDNS}“ není platný.`);
          return;
        }
        if (!certificate.domains.length && !certificate.ips.length) {
          showToast("Zadejte alespoň jednu DNS doménu nebo IP adresu.");
          return;
        }
        if (!getAuthorities().some((authority) => authority.name === certificate.authority)) {
          showToast("Vyberte existující certifikační autoritu.");
          return;
        }
        if (getCertificates().some((item) => item.id !== certificate.id &&
          item.name.toLocaleLowerCase("cs-CZ") === certificate.name.toLocaleLowerCase("cs-CZ"))) {
          showToast("Certifikát s tímto názvem již existuje.");
          return;
        }
        const duplicateCard = Array.from(grid.querySelectorAll(".certificate-editor")).some((item) =>
          item !== card && item.querySelector('[name="name"]').value.trim().toLocaleLowerCase("cs-CZ") ===
            certificate.name.toLocaleLowerCase("cs-CZ"));
        if (duplicateCard) {
          showToast("Certifikát s tímto názvem již existuje.");
          return;
        }
        if (!certificate.organization || !certificate.email ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(certificate.email)) {
          showToast("Vyplňte organizaci a platný e-mail správce.");
          return;
        }
        card.querySelector("header h2").textContent = certificate.name;
        card.dataset.saved = "true";
        saveCertificates();
        updateEmptyState();
        showToast(`Certifikát „${certificate.name}“ byl uložen.`);
      }
      if (deleteButton) {
        const card = deleteButton.closest(".certificate-editor");
        const name = card.querySelector('[name="name"]').value || "certifikát";
        if (!window.confirm(`Opravdu chcete smazat certifikát „${name}“?`)) return;
        card.remove();
        saveCertificates();
        updateEmptyState();
        showToast(`Certifikát „${name}“ byl smazán.`);
      }
    });

    document.getElementById("addCertificate")?.addEventListener("click", () => {
      const settings = getConfigSettings();
      const authorities = getAuthorities();
      const authority = authorities.find((item) =>
        item.name === settings.CertificatesDefaults.CACertName) || getAuthority();
      if (!authority) {
        showToast("Nejprve přidejte certifikační autoritu.");
        return;
      }
      const name = window.prompt("Zadejte název nového certifikátu:", "novy-certifikat");
      if (!name || !name.trim()) return;
      const card = createCertificateCard({
        id: `certificate-${Date.now()}`,
        name: name.trim(),
        domains: [],
        ips: [],
        path: "/etc/ssl/",
        organization: settings.CertificatesDefaults.OrganizationName,
        email: settings.CertificatesDefaults.Email,
        validDays: getConfigSettings().CertificatesDefaults.ValidDays,
        renewThresholdDays: settings.CertificatesDefaults.RenewThresholdDays,
        authority: authority.name,
      }, grid.children.length, false);
      grid.appendChild(card);
      updateEmptyState();
      card.querySelector('[name="domains"]').focus();
    });
    document.getElementById("emptyAddCertificate")?.addEventListener("click", () => {
      document.getElementById("addCertificate").click();
    });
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

    for (const certificate of configuration.CACertificates) {
      if (![certificate.Name, certificate.Path, certificate.OrganizationName, certificate.Email]
        .every((value) => typeof value === "string" && value.trim())) {
        return `CA „${certificate.Name || "bez názvu"}“ nemá vyplněný název, cestu, organizaci nebo e-mail.`;
      }
      if (!Number.isInteger(certificate.ValidDays) || certificate.ValidDays <= 0 ||
        !Number.isInteger(certificate.RenewThresholdDays) ||
        certificate.ValidDays < certificate.RenewThresholdDays) {
        return `CA „${certificate.Name}“ má neplatnou platnost nebo práh obnovy.`;
      }
    }

    for (const certificate of configuration.Certificates) {
      if (![certificate.Name, certificate.Path, certificate.OrganizationName, certificate.Email]
        .every((value) => typeof value === "string" && value.trim())) {
        return `Certifikát „${certificate.Name || "bez názvu"}“ nemá vyplněný název, cestu, organizaci nebo e-mail.`;
      }
      if (!Number.isInteger(certificate.ValidDays) || certificate.ValidDays <= 0 ||
        !Number.isInteger(certificate.RenewThresholdDays) ||
        certificate.ValidDays < certificate.RenewThresholdDays) {
        return `Certifikát „${certificate.Name}“ má neplatnou platnost nebo práh obnovy.`;
      }
      if (certificate.IPs !== undefined && (!Array.isArray(certificate.IPs) ||
        certificate.IPs.some((ip) => typeof ip !== "string"))) {
        return `Certifikát „${certificate.Name}“ má IPs v nesprávném formátu.`;
      }
      const invalidIP = (certificate.IPs || []).find((ip) => !isValidIP(ip));
      if (certificate.DNSNames !== undefined && (!Array.isArray(certificate.DNSNames) ||
        certificate.DNSNames.some((name) => typeof name !== "string"))) {
        return `Certifikát „${certificate.Name}“ má DNSNames v nesprávném formátu.`;
      }
      if (invalidIP) return `Certifikát „${certificate.Name}“ obsahuje neplatnou IP adresu „${invalidIP}“.`;
      const invalidDNS = (certificate.DNSNames || []).find((name) => !isValidDNSName(name));
      if (invalidDNS) return `Certifikát „${certificate.Name}“ obsahuje neplatný DNS název „${invalidDNS}“.`;
      if (!configuration.CACertificates.some((authority) => authority.Name === certificate.CACertName)) {
        return `Certifikát „${certificate.Name}“ odkazuje na neexistující CA „${certificate.CACertName}“.`;
      }
    }
    return "";
  }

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

  setupAuthorityPage();
  setupCertificatesPage();
  setupGlobalSettingsPage();
  setupConfigurationPage();
  setupHomePage();
})();
