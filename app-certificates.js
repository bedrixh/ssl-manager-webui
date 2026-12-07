(() => {
  "use strict";
  const { CERTIFICATES_KEY, defaultAuthority, getAuthorities, getAuthority, getCertificates, getConfigSettings, isValidIP, isValidDNSName, saveJson, showToast } = window.SslManager;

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
  window.SslManager.initializers.push(setupCertificatesPage);
})();
