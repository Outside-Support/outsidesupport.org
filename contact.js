(function () {
  var TIMEOUT_MS = 25000;

  function getConfig() {
    return window.OUTSIDE_SUPPORT_CONTACT_CONFIG || {};
  }
  function getRecipientEmail() {
    return getConfig().recipientEmail || "team@outsidesupport.org";
  }

  // Google Ads conversion. Fires only after the server confirms the
  // Get Started submission. Sends no form data (no names, emails, etc.) -
  // just "a conversion happened." Does nothing if the Google tag isn't on the page.
  function trackAdsConversion() {
    try {
      var ads = window.OUTSIDE_SUPPORT_ADS || {};
      if (typeof window.gtag === "function") {
        if (ads.conversionSendTo) {
          window.gtag("event", "conversion", { send_to: ads.conversionSendTo });
        }
        if (ads.conversionSendToGrant) {
          window.gtag("event", "conversion", { send_to: ads.conversionSendToGrant });
        }
      }
    } catch (err) {
      if (window.console && console.warn) console.warn("Ads conversion tracking failed:", err);
    }
  }

  // Use only a known public guide key. Never copy a URL or form field to GA4.
  function referringGuide() {
    if (!document.referrer) return;
    try {
      var source = new URL(document.referrer);
      if (source.origin !== window.location.origin) return;
      if (source.pathname === "/report-bullying/") return "directory";
      return (window.OUTSIDE_SUPPORT_GUIDES || {})[source.pathname];
    } catch (err) {
      return;
    }
  }

  // Resolves only if the server confirms {ok:true}. Any transport error,
  // non-2xx status, non-JSON body, or ok:false rejects.
  function submitToEndpoint(endpoint, payload) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, TIMEOUT_MS);
    return fetch(endpoint, {
      method: "POST",
      body: new URLSearchParams(payload),
      signal: controller.signal
    })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.text();
      })
      .then(function (text) {
        var data;
        try { data = JSON.parse(text); } catch (err) { throw new Error("Unexpected response from server"); }
        if (!data || data.ok !== true) throw new Error((data && data.error) || "Server rejected the submission");
        return data;
      })
      .finally(function () { clearTimeout(timer); });
  }

  function mailtoFallback(status, recipientEmail, inquiryLink) {
    if (!status) return;
    status.innerHTML =
      'We couldn\'t submit that. Please email <a href="mailto:' + recipientEmail + '">' +
      recipientEmail + "</a> and we'll follow up.";
    if (inquiryLink) status.querySelector("a").href = inquiryLink.href;
  }

  function trackInquiryEvent(event, guide, emailPlacement) {
    if (typeof window.gtag !== "function") return;
    try {
      var params = { send_to: "G-EQTMWCMP8Y", lead_source: "website" };
      if (guide) {
        params.guide = guide;
        params.lead_source = guide === "directory" ? "guide_directory" : "district_guide";
      }
      if (emailPlacement) params.email_placement = emailPlacement;
      window.gtag("event", event, params);
    } catch (err) {
      if (window.console && console.warn) console.warn("Inquiry tracking failed:", err);
    }
  }

  function wireGuideFeedback() {
    document.querySelectorAll("[data-guide-feedback]").forEach(function (poll) {
      var choices = poll.querySelector('[role="group"]');
      var thanks = poll.querySelector('[tabindex="-1"]');
      poll.querySelectorAll("button").forEach(function (button) {
        button.addEventListener("click", function () {
          if (choices.hidden) return;
          choices.hidden = true;
          var helped = button.value === "yes";
          thanks.querySelector("span").hidden = helped;
          thanks.hidden = false;
          thanks.focus({ preventScroll: true });
          trackInquiryEvent(helped ? "guide_feedback_yes" : "guide_feedback_not_yet", poll.dataset.guideFeedback);
        });
      });
      poll.hidden = false;
      document.querySelector("[data-feedback-link]").hidden = false;
    });
  }

  function wireGroupInquiry() {
    var dialog = document.getElementById("group-inquiry");
    if (!dialog) return;
    var form = dialog.querySelector("form");
    document.querySelectorAll("[data-parent-email]").forEach(function (link) {
      link.addEventListener("click", function () {
        trackInquiryEvent("guide_email_click", form.dataset.guide, link.dataset.parentEmail);
      });
    });
    if (!dialog.showModal || !getConfig().endpoint) return;
    document.querySelectorAll('[aria-controls="group-inquiry"]').forEach(function (link) {
      link.addEventListener("click", function (event) {
        event.preventDefault();
        dialog.showModal();
        if (!form.hidden) trackInquiryEvent("guide_cta_click", form.dataset.guide);
      });
    });
    dialog.addEventListener("click", function (event) {
      if (event.target === dialog || event.target.closest("[data-close]")) dialog.close();
    });
  }

  // ---- Simple email capture (waitlist / contact) ----
  function wireEmailCapture() {
    var endpoint = (getConfig().endpoint || "").trim();
    var recipientEmail = getRecipientEmail();

    document.querySelectorAll("[data-email-capture]").forEach(function (form) {
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        var input = form.querySelector('input[type="email"]');
        var status = form.parentNode.querySelector("[data-email-capture-status]");
        var button = form.querySelector('button[type="submit"]');
        var email = input.value.trim();
        if (!email || email.indexOf("@") === -1) {
          if (status) status.textContent = "Please enter a valid email address.";
          return;
        }
        var payload = {
          email: email,
          formType: form.getAttribute("data-email-capture") || "general",
          sourcePage: document.title,
          pageUrl: window.location.href,
          submittedAt: new Date().toISOString()
        };
        if (!endpoint) {
          var subject = encodeURIComponent("Outside Support inquiry");
          var body = encodeURIComponent("Please follow up with me at " + email + ".\n\nSource page: " + window.location.href);
          window.location.href = "mailto:" + recipientEmail + "?subject=" + subject + "&body=" + body;
          if (status) status.textContent = "Your email app should open. Please send the draft so we can follow up.";
          return;
        }
        if (status) status.textContent = "Sending...";
        if (button) button.disabled = true;
        submitToEndpoint(endpoint, payload)
          .then(function () { form.reset(); if (status) status.textContent = "Thanks — we'll be in touch."; })
          .catch(function (err) { if (window.console && console.warn) console.warn("Signup failed:", err); mailtoFallback(status, recipientEmail); })
          .finally(function () { if (button) button.disabled = false; });
      });
    });
  }

  // ---- Referral / interest capture (multi-field, progressive disclosure) ----
  function wireReferralCapture() {
    var endpoint = (getConfig().endpoint || "").trim();
    var recipientEmail = getRecipientEmail();

    // Expand: reveal the fields when "Get started" is clicked.
    document.querySelectorAll("[data-referral-toggle]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var form = btn.parentNode.querySelector("[data-referral-capture]");
        if (!form) return;
        form.hidden = false;
        btn.hidden = true;
        var first = form.querySelector("input, select");
        if (first) first.focus();
      });
    });

    document.querySelectorAll("[data-referral-capture]").forEach(function (form) {
      var pending = false;
      var guide = form.dataset.guide;
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        if (pending || form.hidden) return;
        var status = form.parentNode.querySelector("[data-referral-status]");
        var button = form.querySelector('button[type="submit"]');

        var email = (form.querySelector('[name="email"]') || {}).value || "";
        email = email.trim();
        if (!email || email.indexOf("@") === -1) {
          if (status) status.textContent = "Please enter a valid email address.";
          return;
        }

        var payload = {
          name: (form.querySelector('[name="name"]') || {}).value || "",
          email: email,
          phone: (form.querySelector('[name="phone"]') || {}).value || "",
          school: (form.querySelector('[name="school"]') || {}).value || "",
          grade: (form.elements.namedItem("grade") || {}).value || "",
          parentName: (form.querySelector('[name="parentName"]') || {}).value || "",
          parentEmail: (form.querySelector('[name="parentEmail"]') || {}).value || "",
          parentPhone: (form.querySelector('[name="parentPhone"]') || {}).value || "",
          counselorFollowUp: (function () { var c = form.querySelector('[name="counselorFollowUp"]'); return c ? (c.checked ? "Yes" : "No") : ""; })(),
          formType: form.getAttribute("data-referral-capture") || "interest",
          sourcePage: form.dataset.sourcePage || document.title,
          pageUrl: guide ? document.querySelector('link[rel="canonical"]').href : window.location.href,
          submittedAt: new Date().toISOString()
        };

        if (!endpoint) {
          var body = encodeURIComponent(
            "Name: " + payload.name + "\nEmail: " + payload.email + "\nPhone: " + payload.phone +
            "\nChild's school: " + payload.school + "\nChild's grade: " + payload.grade
          );
          window.location.href = "mailto:" + recipientEmail + "?subject=" + encodeURIComponent("Outside Support interest") + "&body=" + body;
          if (status) status.textContent = "Your email app should open. Please send the draft so we can follow up.";
          return;
        }

        pending = true;
        if (status) status.textContent = "Sending...";
        if (button) button.disabled = true;

        submitToEndpoint(endpoint, payload)
          .then(function () {
            form.hidden = true;
            var msg = form.getAttribute("data-success") || "Thanks — we've got your details. A member of our team will be in touch shortly.";
            if (status) status.textContent = msg;
            if (guide) {
              form.reset();
              document.getElementById("group-title").textContent = "Thanks for reaching out!";
              form.parentNode.querySelector(".inquiry-action[data-close]").hidden = false;
              status.focus();
              trackInquiryEvent("generate_lead", guide);
            } else if (payload.formType === "interest-home") {
              trackInquiryEvent("generate_lead", referringGuide());
            }
            trackAdsConversion();
          })
          .catch(function (err) {
            if (window.console && console.warn) console.warn("Referral failed:", err);
            mailtoFallback(status, recipientEmail, guide && document.querySelector('[aria-controls="group-inquiry"]'));
            if (guide) status.focus();
          })
          .finally(function () { pending = false; if (button) button.disabled = false; });
      });
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    wireEmailCapture();
    wireReferralCapture();
    wireGroupInquiry();
    wireGuideFeedback();
  });
})();
