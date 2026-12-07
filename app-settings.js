(() => {
  "use strict";
  const { CONFIG_SETTINGS_KEY, getConfigSettings, getAuthorities, saveJson, fillFields, cloneTemplate, showToast } = window.SslManager;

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

      fillFields(form, {
        validDays: defaults.ValidDays,
        renewThresholdDays: defaults.RenewThresholdDays,
        organizationName: defaults.OrganizationName,
        email: defaults.Email,
        renewIntervalDays: settings.Daemon.RenewIntervalDays,
        liveConfigReload: settings.Daemon.LiveConfigReload || "",
      });
      const webhookList = document.getElementById("webhookList");
      const emptyWebhooks = document.getElementById("emptyWebhooks");

      function renderWebhooks() {
        const webhooks = getConfigSettings().Daemon.NotificationWebhooks;
        webhookList.replaceChildren(...webhooks.map(createWebhookCard));
        emptyWebhooks.hidden = webhooks.length > 0;
      }

      function createWebhookCard(webhook, index) {
        const card = cloneTemplate("webhookCardTemplate");
        card.querySelector(".webhook-card-header strong").textContent = `Webhook ${index + 1}`;
        fillFields(card, {
          webhookName: webhook.Name,
          webhookUrl: webhook.Url,
          webhookPostData: JSON.stringify(webhook.PostData, null, 2),
          notifyFail: webhook.NotifyFail,
          notifySuccess: webhook.NotifySuccess,
        });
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
  window.SslManager.initializers.push(setupGlobalSettingsPage);
})();
