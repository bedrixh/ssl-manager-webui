(() => {
  "use strict";
  const { CONFIG_SETTINGS_KEY, el, isObj, getConfigSettings, getAuthorities, saveJson, fillFields, fillSelect, cloneTemplate, showToast } = window.SslManager;

  window.SslManager.initializers.push(() => {
    const form = el("globalSettingsForm");
    if (!form) return;

    const settings = getConfigSettings();
    const defaults = settings.CertificatesDefaults;
    const authoritySelect = form.elements.caCertName;
    fillSelect(authoritySelect, getAuthorities().map((a) => a.name), defaults.CACertName, "Nejprve přidejte certifikační autoritu");
    fillFields(form, {
      validDays: defaults.ValidDays,
      renewThresholdDays: defaults.RenewThresholdDays,
      organizationName: defaults.OrganizationName,
      email: defaults.Email,
      renewIntervalDays: settings.Daemon.RenewIntervalDays,
      liveConfigReload: settings.Daemon.LiveConfigReload || "",
    });

    const webhookList = el("webhookList");
    const createWebhookCard = (webhook) => {
      const card = cloneTemplate("webhookCardTemplate");
      fillFields(card, {
        webhookName: webhook.Name,
        webhookUrl: webhook.Url,
        webhookPostData: JSON.stringify(webhook.PostData, null, 2),
        notifyFail: webhook.NotifyFail,
        notifySuccess: webhook.NotifySuccess,
      });
      return card;
    };

    webhookList.replaceChildren(...settings.Daemon.NotificationWebhooks.map(createWebhookCard));

    el("addWebhook").addEventListener("click", () => {
      const card = createWebhookCard({ Name: "", Url: "", PostData: {}, NotifyFail: true, NotifySuccess: false });
      webhookList.appendChild(card);
      card.querySelector('[name="webhookName"]').focus();
    });

    webhookList.addEventListener("click", (event) => {
      if (event.target.closest(".remove-webhook")) event.target.closest(".webhook-card").remove();
    });

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const error = el("globalSettingsError");
      error.hidden = true;
      if (!form.reportValidity()) return;

      const webhooks = [];
      for (const card of webhookList.querySelectorAll(".webhook-card")) {
        try {
          const postData = JSON.parse(card.querySelector('[name="webhookPostData"]').value || "{}");
          if (!isObj(postData)) throw 0;
          webhooks.push({
            Name: card.querySelector('[name="webhookName"]').value.trim(),
            Url: card.querySelector('[name="webhookUrl"]').value.trim(),
            PostData: postData,
            NotifyFail: card.querySelector('[name="notifyFail"]').checked,
            NotifySuccess: card.querySelector('[name="notifySuccess"]').checked,
          });
        } catch {
          error.textContent = `Webhook ${webhooks.length + 1} obsahuje neplatná PostData (musí být JSON objekt).`;
          error.hidden = false;
          return;
        }
      }

      if (Number(form.elements.renewThresholdDays.value) > Number(form.elements.validDays.value)) {
        error.textContent = "Výchozí práh obnovy nesmí být delší než výchozí platnost certifikátu.";
        error.hidden = false;
        return;
      }

      const current = getConfigSettings();
      saveJson(CONFIG_SETTINGS_KEY, {
        ...current,
        CertificatesDefaults: {
          ...current.CertificatesDefaults,
          ValidDays: Number(form.elements.validDays.value),
          RenewThresholdDays: Number(form.elements.renewThresholdDays.value),
          OrganizationName: form.elements.organizationName.value.trim(),
          Email: form.elements.email.value.trim(),
          CACertName: authoritySelect.value,
        },
        Daemon: {
          ...current.Daemon,
          RenewIntervalDays: Number(form.elements.renewIntervalDays.value),
          NotificationWebhooks: webhooks,
          LiveConfigReload: form.elements.liveConfigReload.value.trim(),
        },
      });
      showToast("Výchozí hodnoty a nastavení daemonu byla uložena.");
    });
  });
})();
