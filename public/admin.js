(() => {
  "use strict";

  const STORAGE_KEY = "color-scheme";
  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  const themeToggle = document.getElementById("theme-toggle");

  const loginView = document.getElementById("login-view");
  const adminShell = document.getElementById("admin-shell");
  const loginForm = document.getElementById("login-form");
  const loginError = document.getElementById("login-error");
  const toggleLoginPw = document.getElementById("toggle-login-pw");
  const loginPwInput = document.getElementById("login-password");

  const panelRoot = document.getElementById("admin-panel-root");
  const draftPill = document.getElementById("draft-status-pill");
  const unreadBadge = document.getElementById("unread-badge");
  const toastEl = document.getElementById("toast");
  const liveStatus = document.getElementById("live-status");

  const previewDialog = document.getElementById("preview-dialog");
  const previewIframe = document.getElementById("preview-iframe");
  const previewWrap = document.getElementById("preview-frame-wrap");
  const confirmDialog = document.getElementById("confirm-dialog");
  const confirmMessage = document.getElementById("confirm-message");
  const editorDialog = document.getElementById("editor-dialog");
  const editorTitle = document.getElementById("editor-title");
  const editorForm = document.getElementById("editor-form");

  const adminSidebar = document.getElementById("admin-sidebar");
  const mobileMenuBtn = document.getElementById("mobile-menu-btn");

  let activePanel = "overview";
  let state = {
    portfolio: null,
    overview: null,
    media: [],
    messages: [],
    emailForwarding: null,
    smtp: null
  };
  let toastTimer = null;

  // --- DOM Helpers ---
  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") node.className = v;
      else if (k === "style" && typeof v === "object") Object.assign(node.style, v);
      else if (["checked", "disabled", "required", "hidden", "selected", "multiple", "controls"].includes(k)) {
        node[k] = Boolean(v);
      } else if (k === "value") {
        node.value = String(v);
      } else {
        node.setAttribute(k, v === true ? "" : String(v));
      }
    }
    for (const child of children.flat()) {
      if (child === null || child === undefined || child === false) continue;
      if (typeof child === "string" || typeof child === "number") {
        node.appendChild(document.createTextNode(String(child)));
      } else {
        node.appendChild(child);
      }
    }
    return node;
  }

  function announce(msg) {
    if (!liveStatus) return;
    liveStatus.textContent = "";
    requestAnimationFrame(() => {
      liveStatus.textContent = msg;
    });
  }

  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 3500);
    announce(msg);
  }

  // --- Theme switcher ---
  const darkMediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
  const getSystemScheme = () => (darkMediaQuery.matches ? "dark" : "light");
  const getStoredScheme = () => {
    try {
      const v = localStorage.getItem(STORAGE_KEY);
      return v === "light" || v === "dark" ? v : null;
    } catch {
      return null;
    }
  };
  if (themeToggle && colorSchemeMeta) {
    themeToggle.addEventListener("click", () => {
      const current = getStoredScheme() ?? getSystemScheme();
      const target = current === "dark" ? "light" : "dark";
      const system = getSystemScheme();
      if (target !== system) {
        try { localStorage.setItem(STORAGE_KEY, target); } catch {}
        colorSchemeMeta.content = target;
      } else {
        try { localStorage.removeItem(STORAGE_KEY); } catch {}
        colorSchemeMeta.content = "light dark";
      }
      announce(`Switched to ${target} theme`);
    });
  }

  // --- Mobile sidebar toggle ---
  if (mobileMenuBtn && adminSidebar) {
    mobileMenuBtn.addEventListener("click", () => {
      const open = adminSidebar.classList.toggle("open");
      mobileMenuBtn.setAttribute("aria-expanded", String(open));
    });
  }

  // --- API Helpers ---
  async function apiFetch(url, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (!(options.body instanceof FormData) && options.body && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    const res = await fetch(url, { ...options, headers });
    if (res.status === 401 && !url.startsWith("/api/auth/")) {
      showLogin();
      throw new Error("Session expired. Please sign in again.");
    }
    const contentType = res.headers.get("content-type") || "";
    const payload = contentType.includes("application/json") ? await res.json() : null;
    if (!res.ok) {
      throw new Error((payload && payload.error) || `Request failed (${res.status})`);
    }
    return payload;
  }

  async function uploadSingleFile(file) {
    const prep = await apiFetch("/api/admin/upload-url", {
      method: "POST",
      body: JSON.stringify({
        originalName: file.name,
        mimeType: file.type,
        sizeBytes: file.size
      })
    });

    if (prep.mode === "signed" && prep.signedUrl) {
      const fd = new FormData();
      fd.append("cacheControl", "3600");
      fd.append("", file);
      const putRes = await fetch(prep.signedUrl, { method: "PUT", body: fd });
      if (!putRes.ok) {
        const errText = await putRes.text().catch(() => "");
        throw new Error(`Direct cloud upload failed (${putRes.status}): ${errText || "check Storage bucket"}`);
      }
      return apiFetch("/api/admin/upload-complete", {
        method: "POST",
        body: JSON.stringify({
          originalName: file.name,
          filename: prep.filename,
          mimeType: file.type,
          sizeBytes: file.size,
          url: prep.publicUrl
        })
      });
    }

    const fd = new FormData();
    fd.append("file", file);
    return apiFetch("/api/admin/upload", { method: "POST", body: fd });
  }

  function confirmDelete(message) {
    return new Promise((resolve) => {
      confirmMessage.textContent = message;
      confirmDialog.returnValue = "";
      const onClose = () => {
        confirmDialog.removeEventListener("close", onClose);
        const ok = confirmDialog.returnValue === "confirm";
        confirmDialog.returnValue = "";
        resolve(ok);
      };
      confirmDialog.addEventListener("close", onClose);
      confirmDialog.showModal();
    });
  }

  // --- Auth flow ---
  function showLogin() {
    adminShell.hidden = true;
    loginView.hidden = false;
  }

  function showDashboard() {
    loginView.hidden = true;
    adminShell.hidden = false;
  }

  if (toggleLoginPw && loginPwInput) {
    toggleLoginPw.addEventListener("click", () => {
      const showing = loginPwInput.type === "text";
      loginPwInput.type = showing ? "password" : "text";
      toggleLoginPw.setAttribute("aria-pressed", String(!showing));
      toggleLoginPw.textContent = showing ? "Show" : "Hide";
      toggleLoginPw.setAttribute("aria-label", showing ? "Show password" : "Hide password");
    });
  }

  if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      loginError.textContent = "";
      const username = document.getElementById("login-username").value.trim();
      const password = loginPwInput.value;
      const btn = document.getElementById("login-submit");
      btn.disabled = true;
      btn.textContent = "Signing in…";
      try {
        await apiFetch("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ username, password })
        });
        loginPwInput.value = "";
        showDashboard();
        await refreshAll();
      } catch (err) {
        loginError.textContent = err.message;
      } finally {
        btn.disabled = false;
        btn.textContent = "Sign In to Dashboard";
      }
    });
  }

  document.getElementById("logout-btn").addEventListener("click", async () => {
    await apiFetch("/api/auth/logout", { method: "POST" });
    showLogin();
    showToast("Signed out.");
  });

  // --- Data Refresh & Top Bar Actions ---
  async function refreshAll() {
    const [portfolio, overview, mediaRes, messagesRes, smtpRes] = await Promise.all([
      apiFetch("/api/admin/portfolio"),
      apiFetch("/api/admin/overview"),
      apiFetch("/api/admin/media"),
      apiFetch("/api/admin/messages"),
      apiFetch("/api/admin/smtp").catch(() => null)
    ]);
    state.portfolio = portfolio;
    state.overview = overview;
    state.media = mediaRes.items || [];
    state.messages = messagesRes.messages || [];
    state.emailForwarding = messagesRes.email_forwarding || null;
    state.smtp = smtpRes || null;

    updateStatusIndicators();
    renderActivePanel();
  }

  function updateStatusIndicators() {
    const snap = state.overview?.snapshot;
    if (draftPill && snap) {
      if (snap.has_unpublished_changes) {
        draftPill.textContent = "Unpublished Draft Changes";
        draftPill.classList.add("dirty");
      } else {
        draftPill.textContent = "Live & Synced";
        draftPill.classList.remove("dirty");
      }
    }
    const unread = state.overview?.counts?.unread_messages || 0;
    if (unreadBadge) {
      unreadBadge.textContent = String(unread);
      unreadBadge.hidden = unread === 0;
    }
  }

  async function publishNow() {
    try {
      await apiFetch("/api/admin/publish", { method: "POST" });
      showToast("Published changes to live portfolio!");
      await refreshAll();
    } catch (err) {
      showToast(err.message);
    }
  }

  document.getElementById("publish-btn").addEventListener("click", publishNow);
  document.getElementById("preview-publish-btn").addEventListener("click", async () => {
    await publishNow();
    previewDialog.close();
  });

  function openPreview() {
    previewIframe.src = `/?preview=1&t=${Date.now()}`;
    previewDialog.showModal();
  }
  document.getElementById("preview-btn").addEventListener("click", openPreview);
  document.getElementById("preview-refresh-btn").addEventListener("click", () => {
    previewIframe.src = `/?preview=1&t=${Date.now()}`;
  });
  document.getElementById("preview-desktop-btn").addEventListener("click", (e) => {
    previewWrap.classList.remove("mobile-mode");
    e.currentTarget.setAttribute("aria-pressed", "true");
    document.getElementById("preview-mobile-btn").setAttribute("aria-pressed", "false");
  });
  document.getElementById("preview-mobile-btn").addEventListener("click", (e) => {
    previewWrap.classList.add("mobile-mode");
    e.currentTarget.setAttribute("aria-pressed", "true");
    document.getElementById("preview-desktop-btn").setAttribute("aria-pressed", "false");
  });

  // --- Sidebar Navigation ---
  document.querySelectorAll(".nav-tab[data-panel]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activePanel = btn.dataset.panel;
      document.querySelectorAll(".nav-tab").forEach((t) => t.classList.toggle("active", t === btn));
      if (adminSidebar.classList.contains("open")) {
        adminSidebar.classList.remove("open");
        mobileMenuBtn.setAttribute("aria-expanded", "false");
      }
      renderActivePanel();
    });
  });

  // --- Drag & Drop + Button Reordering Helper ---
  function wireReorderList(container, onReorder) {
    let draggedId = null;

    function getOrderedIds() {
      return Array.from(container.children).map((row) => row.dataset.id);
    }

    Array.from(container.children).forEach((row) => {
      row.setAttribute("draggable", "true");
      row.addEventListener("dragstart", (e) => {
        draggedId = row.dataset.id;
        row.classList.add("dragging");
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", draggedId || "");
      });
      row.addEventListener("dragend", () => {
        row.classList.remove("dragging");
        draggedId = null;
      });
      row.addEventListener("dragover", (e) => {
        e.preventDefault();
        const draggingEl = container.querySelector(".dragging");
        if (!draggingEl || draggingEl === row) return;
        const rect = row.getBoundingClientRect();
        const after = e.clientY > rect.top + rect.height / 2;
        if (after) row.after(draggingEl);
        else row.before(draggingEl);
      });
      row.addEventListener("drop", async (e) => {
        e.preventDefault();
        if (draggedId !== null) {
          await onReorder(getOrderedIds());
        }
      });
    });
  }

  function makeMoveButtons(index, total, onMove) {
    const up = el("button", { type: "button", class: "button button-ghost button-sm", disabled: index === 0, "aria-label": "Move up" }, "↑");
    const down = el("button", { type: "button", class: "button button-ghost button-sm", disabled: index === total - 1, "aria-label": "Move down" }, "↓");
    up.addEventListener("click", () => onMove(-1));
    down.addEventListener("click", () => onMove(1));
    return [up, down];
  }

  // --- Form Field Builders ---
  function fieldInput(id, label, value = "", opts = {}) {
    const input = el(opts.type === "textarea" ? "textarea" : "input", {
      id,
      name: id,
      type: opts.type === "textarea" ? undefined : opts.type || "text",
      placeholder: opts.placeholder || "",
      required: opts.required || false,
      min: opts.min,
      max: opts.max
    });
    input.value = value ?? "";
    return el("div", { class: "form-field" }, el("label", { for: id }, label), input);
  }

  function fieldUploadInput(id, label, value = "", accept = "image/*") {
    const urlInput = el("input", { id, name: id, type: "url", placeholder: "/uploads/... or https://..." });
    urlInput.value = value ?? "";
    const fileInput = el("input", { type: "file", accept, hidden: true, "aria-label": `Upload file for ${label}` });
    const uploadBtn = el("button", { type: "button", class: "button button-secondary button-sm" }, "Upload File");
    uploadBtn.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      uploadBtn.disabled = true;
      uploadBtn.textContent = "Uploading…";
      try {
        const res = await uploadSingleFile(file);
        urlInput.value = res.url;
        showToast("File uploaded!");
      } catch (err) {
        showToast(err.message);
      } finally {
        uploadBtn.disabled = false;
        uploadBtn.textContent = "Upload File";
        fileInput.value = "";
      }
    });
    return el(
      "div",
      { class: "form-field" },
      el("label", { for: id }, label),
      el("div", { class: "upload-row" }, urlInput, uploadBtn, fileInput)
    );
  }

  function openEditorDialog(title, fieldsBuilder, onSubmit) {
    editorTitle.textContent = title;
    editorForm.replaceChildren();

    const bodyNode = fieldsBuilder();
    const saveDraftBtn = el("button", { type: "submit", class: "button button-secondary", "data-publish": "false" }, "Save as Draft");
    const savePubBtn = el("button", { type: "submit", class: "button button-primary", "data-publish": "true" }, "Save & Publish");
    const cancelBtn = el("button", { type: "button", class: "button button-ghost" }, "Cancel");
    cancelBtn.addEventListener("click", () => editorDialog.close());

    editorForm.append(
      bodyNode,
      el("div", { class: "dialog-footer" }, cancelBtn, saveDraftBtn, savePubBtn)
    );

    editorForm.onsubmit = async (e) => {
      e.preventDefault();
      const submitter = e.submitter;
      const publish = submitter?.dataset?.publish === "true";
      try {
        await onSubmit(publish);
        editorDialog.close();
        await refreshAll();
      } catch (err) {
        showToast(err.message);
      }
    };

    editorDialog.showModal();
  }

  // --- Panel Renderers ---
  function renderOverview() {
    const ov = state.overview;
    if (!ov) return;
    const c = ov.counts;
    const a = ov.analytics;

    const stats = [
      ["Published Projects", c.projects_published],
      ["Draft Projects", c.projects_draft],
      ["Skills", c.skills],
      ["Experiences", c.experiences],
      ["Unread Messages", c.unread_messages],
      ["Total Visits", a.total_visits],
      ["Visits (7 Days)", a.visits_7d],
      ["Media Uploads", c.media]
    ];

    const maxCount = Math.max(1, ...(a.daily || []).map((d) => d.count));
    const chart = (a.daily || []).length
      ? el(
          "div",
          { class: "chart-bars", role: "img", "aria-label": "Daily visits over the last 14 days" },
          a.daily.map((d) =>
            el(
              "div",
              { class: "chart-col", title: `${d.day}: ${d.count} visits` },
              el("span", { class: "chart-day" }, String(d.count)),
              el("div", {
                class: "chart-bar",
                style: { blockSize: `${Math.max(8, Math.round((d.count / maxCount) * 100))}%` }
              }),
              el("span", { class: "chart-day" }, d.day.slice(5))
            )
          )
        )
      : el("p", {}, "No visits recorded yet. Visit your live portfolio to start seeing analytics.");

    const discardBtn = ov.snapshot?.has_unpublished_changes
      ? el("button", { type: "button", class: "button button-ghost button-sm" }, "Discard Draft Changes")
      : null;
    if (discardBtn) {
      discardBtn.addEventListener("click", async () => {
        if (!(await confirmDelete("Discard all unpublished draft changes and revert to the live version?"))) return;
        await apiFetch("/api/admin/discard-draft", { method: "POST" });
        showToast("Draft changes discarded.");
        await refreshAll();
      });
    }

    const previewBtn = el("button", { type: "button", class: "button button-secondary button-sm" }, "Live Preview");
    previewBtn.addEventListener("click", openPreview);
    const pubBtn = el("button", { type: "button", class: "button button-primary button-sm" }, "Publish Changes");
    pubBtn.addEventListener("click", publishNow);

    panelRoot.replaceChildren(
      el(
        "div",
        { class: "panel-header" },
        el("div", {}, el("p", { class: "section-kicker" }, "Dashboard"), el("h1", {}, "Overview & Analytics")),
        el("div", { class: "cms-row-actions" }, discardBtn, previewBtn, pubBtn)
      ),
      el(
        "div",
        { class: "stats-grid" },
        stats.map(([label, val]) =>
          el("div", { class: "card stat-card" }, el("p", { class: "stat-label" }, label), el("p", { class: "stat-value" }, String(val)))
        )
      ),
      el(
        "div",
        { class: "analytics-grid" },
        el("div", { class: "card" }, el("h2", {}, "Portfolio Traffic (Last 14 Days)"), chart),
        el(
          "div",
          { class: "card" },
          el("h2", {}, "Top Viewed Projects"),
          (a.top_projects || []).length
            ? el(
                "ul",
                { class: "bullet-list", style: "margin-block-start: 0.85rem;" },
                a.top_projects.map((p) => el("li", {}, `${p.project_slug} — ${p.views} views`))
              )
            : el("p", { style: "margin-block-start: 0.85rem;" }, "No project page views yet.")
        )
      )
    );
  }

  function renderProfilePanel() {
    const p = state.portfolio.profile || {};
    const socials = Array.isArray(p.social_links) ? [...p.social_links] : [];
    const highlights = Array.isArray(p.highlights) ? [...p.highlights] : [];

    const nameF = fieldInput("p-name", "Full Name *", p.name, { required: true });
    const titleF = fieldInput("p-title", "Professional Title *", p.title, { required: true });
    const availF = fieldInput("p-avail", "Availability Status", p.availability_text);
    const locF = fieldInput("p-loc", "Location", p.location);
    const emailF = fieldInput("p-email", "Email", p.email, { type: "email" });
    const phoneF = fieldInput("p-phone", "Phone", p.phone);
    const tagF = fieldInput("p-tagline", "Hero Introduction / Tagline", p.tagline, { type: "textarea" });
    const bioF = fieldInput("p-bio", "About Me Bio", p.bio, { type: "textarea" });
    const avatarF = fieldUploadInput("p-avatar", "Profile Picture", p.profile_image_url, "image/*");
    const resumeF = fieldUploadInput("p-resume", "Resume / CV PDF", p.resume_pdf_url, "application/pdf");
    const seoTitleF = fieldInput("p-seotitle", "SEO Title", p.seo_title);
    const seoDescF = fieldInput("p-seodesc", "SEO Description", p.seo_description, { type: "textarea" });
    const ogImgF = fieldUploadInput("p-og", "Social Share OG Image", p.og_image_url, "image/*");

    const socialContainer = el("div", { class: "cms-list" });
    function redrawSocials() {
      socialContainer.replaceChildren(
        ...socials.map((s, idx) => {
          const plat = el("input", { type: "text", placeholder: "Platform (e.g. LinkedIn, GitHub)", value: s.platform });
          const url = el("input", { type: "url", placeholder: "https://...", value: s.url });
          plat.addEventListener("input", () => { socials[idx].platform = plat.value; });
          url.addEventListener("input", () => { socials[idx].url = url.value; });
          const rm = el("button", { type: "button", class: "button button-ghost button-sm" }, "Remove");
          rm.addEventListener("click", () => { socials.splice(idx, 1); redrawSocials(); });
          return el("div", { class: "cms-row" }, plat, url, rm);
        })
      );
    }
    redrawSocials();
    const addSocialBtn = el("button", { type: "button", class: "button button-secondary button-sm" }, "+ Add Social Link");
    addSocialBtn.addEventListener("click", () => { socials.push({ platform: "", url: "" }); redrawSocials(); });

    const hlContainer = el("div", { class: "cms-list" });
    function redrawHighlights() {
      hlContainer.replaceChildren(
        ...highlights.map((h, idx) => {
          const lbl = el("input", { type: "text", placeholder: "Label (e.g. CGPA)", value: h.label });
          const val = el("input", { type: "text", placeholder: "Value (e.g. 8.34 / 10)", value: h.value });
          lbl.addEventListener("input", () => { highlights[idx].label = lbl.value; });
          val.addEventListener("input", () => { highlights[idx].value = val.value; });
          const rm = el("button", { type: "button", class: "button button-ghost button-sm" }, "Remove");
          rm.addEventListener("click", () => { highlights.splice(idx, 1); redrawHighlights(); });
          return el("div", { class: "cms-row" }, lbl, val, rm);
        })
      );
    }
    redrawHighlights();
    const addHlBtn = el("button", { type: "button", class: "button button-secondary button-sm" }, "+ Add Highlight");
    addHlBtn.addEventListener("click", () => { highlights.push({ label: "", value: "" }); redrawHighlights(); });

    const form = el(
      "form",
      { class: "card contact-form" },
      el("div", { class: "form-grid-2" }, nameF, titleF, availF, locF, emailF, phoneF),
      tagF,
      bioF,
      el("div", { class: "form-grid-2" }, avatarF, resumeF),
      el("h2", {}, "Hero Quick Highlights"),
      hlContainer,
      addHlBtn,
      el("h2", {}, "Social Media Links"),
      socialContainer,
      addSocialBtn,
      el("h2", {}, "SEO & Social Sharing Metadata"),
      seoTitleF,
      seoDescF,
      ogImgF,
      el(
        "div",
        { class: "dialog-footer" },
        el("button", { type: "submit", class: "button button-secondary", "data-publish": "false" }, "Save as Draft"),
        el("button", { type: "submit", class: "button button-primary", "data-publish": "true" }, "Save & Publish")
      )
    );

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const publishNowFlag = e.submitter?.dataset?.publish === "true";
      try {
        await apiFetch("/api/admin/profile", {
          method: "PUT",
          body: JSON.stringify({
            name: document.getElementById("p-name").value.trim(),
            title: document.getElementById("p-title").value.trim(),
            availability_text: document.getElementById("p-avail").value.trim(),
            location: document.getElementById("p-loc").value.trim(),
            email: document.getElementById("p-email").value.trim(),
            phone: document.getElementById("p-phone").value.trim(),
            tagline: document.getElementById("p-tagline").value.trim(),
            bio: document.getElementById("p-bio").value.trim(),
            profile_image_url: document.getElementById("p-avatar").value.trim(),
            resume_pdf_url: document.getElementById("p-resume").value.trim(),
            seo_title: document.getElementById("p-seotitle").value.trim(),
            seo_description: document.getElementById("p-seodesc").value.trim(),
            og_image_url: document.getElementById("p-og").value.trim(),
            social_links: socials,
            highlights,
            publishNow: publishNowFlag
          })
        });
        showToast(publishNowFlag ? "Profile saved & published!" : "Profile saved as draft.");
        await refreshAll();
      } catch (err) {
        showToast(err.message);
      }
    });

    panelRoot.replaceChildren(
      el("div", { class: "panel-header" }, el("div", {}, el("p", { class: "section-kicker" }, "Personal Info"), el("h1", {}, "Profile, Bio, Resume & SEO"))),
      form
    );
  }

  function renderSectionsPanel() {
    const sections = [...(state.portfolio.sections || [])];
    const listEl = el("div", { class: "cms-list" });

    async function saveSections(publishNowFlag) {
      await apiFetch("/api/admin/sections", {
        method: "PUT",
        body: JSON.stringify({ sections, publishNow: publishNowFlag })
      });
      showToast(publishNowFlag ? "Section layout published!" : "Section layout saved as draft.");
      await refreshAll();
    }

    function draw() {
      listEl.replaceChildren(
        ...sections.map((sec, idx) => {
          const labelInput = el("input", { type: "text", value: sec.label, "aria-label": `Label for ${sec.section_key}` });
          labelInput.addEventListener("input", () => { sec.label = labelInput.value; });

          const visCheck = el("input", { type: "checkbox", checked: sec.visible });
          visCheck.addEventListener("change", () => { sec.visible = visCheck.checked; });

          const row = el(
            "div",
            { class: "cms-row", "data-id": sec.section_key },
            el(
              "div",
              { class: "cms-row-main" },
              el("span", { class: "drag-grip", "aria-hidden": "true" }, "⋮⋮"),
              labelInput,
              el("code", {}, `#${sec.section_key}`)
            ),
            el(
              "div",
              { class: "cms-row-actions" },
              el("label", { class: "inline-check" }, visCheck, "Visible"),
              makeMoveButtons(idx, sections.length, (delta) => {
                const target = idx + delta;
                const [moved] = sections.splice(idx, 1);
                sections.splice(target, 0, moved);
                draw();
              })
            )
          );
          return row;
        })
      );

      wireReorderList(listEl, (orderedKeys) => {
        const map = new Map(sections.map((s) => [s.section_key, s]));
        sections.splice(0, sections.length, ...orderedKeys.map((k) => map.get(k)));
        draw();
      });
    }
    draw();

    const saveDraftBtn = el("button", { type: "button", class: "button button-secondary" }, "Save as Draft");
    saveDraftBtn.addEventListener("click", () => saveSections(false));
    const savePubBtn = el("button", { type: "button", class: "button button-primary" }, "Save & Publish");
    savePubBtn.addEventListener("click", () => saveSections(true));

    panelRoot.replaceChildren(
      el(
        "div",
        { class: "panel-header" },
        el("div", {}, el("p", { class: "section-kicker" }, "Layout"), el("h1", {}, "Reorder & Toggle Portfolio Sections")),
        el("div", { class: "cms-row-actions" }, saveDraftBtn, savePubBtn)
      ),
      el("p", { class: "project-summary" }, "Drag rows or use the arrow buttons to reorder sections, rename section headings, or toggle visibility."),
      listEl
    );
  }

  function renderProjectsPanel() {
    let query = "";
    let statusFilter = "all";
    let sortBy = "order";
    const listEl = el("div", { class: "cms-list" });

    function openProjectModal(proj = null) {
      const isEdit = Boolean(proj);
      openEditorDialog(
        isEdit ? `Edit Project: ${proj.title}` : "Add New Project",
        () => {
          const titleF = fieldInput("pr-title", "Title *", proj?.title, { required: true });
          const slugF = fieldInput("pr-slug", "URL Slug (auto if blank)", proj?.slug);
          const catF = fieldInput("pr-cat", "Category", proj?.category || "Machine Learning");
          const badgeF = fieldInput("pr-badge", "Award / Badge", proj?.badge);
          const sumF = fieldInput("pr-sum", "Short Summary *", proj?.summary, { type: "textarea", required: true });
          const descF = fieldInput("pr-desc", "Full Case Study Description", proj?.description, { type: "textarea" });
          const techF = fieldInput("pr-tech", "Tech Stack (comma separated)", (proj?.tech_stack || []).join(", "));
          const hlF = fieldInput("pr-hl", "Key Highlights (one per line)", (proj?.highlights || []).join("\n"), { type: "textarea" });
          const thumbF = fieldUploadInput("pr-thumb", "Thumbnail Image", proj?.thumbnail_url, "image/*");
          const videoF = fieldUploadInput("pr-video", "Demo Video (MP4/WebM or URL)", proj?.video_url, "video/mp4,video/webm");
          const galleryF = fieldInput("pr-gallery", "Gallery Image URLs (one per line)", (proj?.gallery || []).join("\n"), { type: "textarea" });
          const galUploadBtn = el("button", { type: "button", class: "button button-secondary button-sm" }, "+ Upload Gallery Image");
          const galFile = el("input", { type: "file", accept: "image/*", multiple: true, hidden: true });
          galUploadBtn.addEventListener("click", () => galFile.click());
          galFile.addEventListener("change", async () => {
            const ta = document.getElementById("pr-gallery");
            for (const f of galFile.files) {
              const res = await uploadSingleFile(f);
              ta.value = ta.value ? `${ta.value}\n${res.url}` : res.url;
            }
            showToast("Gallery image(s) uploaded!");
            galFile.value = "";
          });

          const gitF = fieldInput("pr-git", "GitHub URL", proj?.github_url, { type: "url" });
          const demoF = fieldInput("pr-demo", "Live Demo URL", proj?.demo_url, { type: "url" });
          const statusSel = el("select", { id: "pr-status" },
            el("option", { value: "published", selected: (proj?.status || "published") === "published" }, "Published"),
            el("option", { value: "draft", selected: proj?.status === "draft" }, "Draft")
          );
          const featCheck = el("input", { id: "pr-feat", type: "checkbox", checked: proj?.featured });

          return el(
            "div",
            { class: "contact-form" },
            el("div", { class: "form-grid-2" }, titleF, slugF, catF, badgeF),
            sumF,
            descF,
            techF,
            hlF,
            el("div", { class: "form-grid-2" }, thumbF, videoF),
            galleryF,
            el("div", { class: "upload-row" }, galUploadBtn, galFile),
            el("div", { class: "form-grid-2" }, gitF, demoF),
            el(
              "div",
              { class: "form-grid-2" },
              el("div", { class: "form-field" }, el("label", { for: "pr-status" }, "Item Status"), statusSel),
              el("label", { class: "inline-check" }, featCheck, "Featured Project")
            )
          );
        },
        async (publishNowFlag) => {
          const payload = {
            title: document.getElementById("pr-title").value.trim(),
            slug: document.getElementById("pr-slug").value.trim(),
            category: document.getElementById("pr-cat").value.trim(),
            badge: document.getElementById("pr-badge").value.trim(),
            summary: document.getElementById("pr-sum").value.trim(),
            description: document.getElementById("pr-desc").value.trim(),
            tech_stack: document.getElementById("pr-tech").value,
            highlights: document.getElementById("pr-hl").value,
            thumbnail_url: document.getElementById("pr-thumb").value.trim(),
            video_url: document.getElementById("pr-video").value.trim(),
            gallery: document.getElementById("pr-gallery").value,
            github_url: document.getElementById("pr-git").value.trim(),
            demo_url: document.getElementById("pr-demo").value.trim(),
            status: document.getElementById("pr-status").value,
            featured: document.getElementById("pr-feat").checked,
            publishNow: publishNowFlag
          };
          if (isEdit) {
            await apiFetch(`/api/admin/projects/${proj.id}`, { method: "PUT", body: JSON.stringify(payload) });
          } else {
            await apiFetch("/api/admin/projects", { method: "POST", body: JSON.stringify(payload) });
          }
          showToast(publishNowFlag ? "Project saved & published!" : "Project saved as draft.");
        }
      );
    }

    function drawList() {
      let items = [...(state.portfolio.projects || [])];
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        items = items.filter((p) =>
          [p.title, p.category, p.summary, ...(p.tech_stack || [])].join(" ").toLowerCase().includes(q)
        );
      }
      if (statusFilter !== "all") {
        items = items.filter((p) => p.status === statusFilter);
      }
      if (sortBy === "title") items.sort((a, b) => a.title.localeCompare(b.title));
      else if (sortBy === "newest") items.sort((a, b) => b.id - a.id);

      listEl.replaceChildren(
        ...items.map((p, idx) => {
          const editBtn = el("button", { type: "button", class: "button button-secondary button-sm" }, "Edit");
          editBtn.addEventListener("click", () => openProjectModal(p));
          const delBtn = el("button", { type: "button", class: "button button-ghost button-sm" }, "Delete");
          delBtn.addEventListener("click", async () => {
            if (!(await confirmDelete(`Delete project "${p.title}"?`))) return;
            await apiFetch(`/api/admin/projects/${p.id}`, { method: "DELETE" });
            showToast("Project deleted.");
            await refreshAll();
          });

          const moves = sortBy === "order" && !query && statusFilter === "all"
            ? makeMoveButtons(idx, items.length, async (delta) => {
                const ids = items.map((x) => x.id);
                const [m] = ids.splice(idx, 1);
                ids.splice(idx + delta, 0, m);
                await apiFetch("/api/admin/projects/reorder", { method: "PUT", body: JSON.stringify({ ids }) });
                await refreshAll();
              })
            : [];

          return el(
            "div",
            { class: "cms-row", "data-id": String(p.id) },
            el(
              "div",
              { class: "cms-row-main" },
              el("span", { class: "drag-grip", "aria-hidden": "true" }, "⋮⋮"),
              p.thumbnail_url ? el("img", { src: p.thumbnail_url, alt: "", class: "cms-thumb" }) : null,
              el(
                "div",
                {},
                el("strong", {}, p.title),
                el("p", {}, `${p.category} · ${p.status === "draft" ? "DRAFT" : "Published"}`)
              )
            ),
            el("div", { class: "cms-row-actions" }, moves, editBtn, delBtn)
          );
        })
      );

      if (sortBy === "order" && !query && statusFilter === "all") {
        wireReorderList(listEl, async (ids) => {
          await apiFetch("/api/admin/projects/reorder", { method: "PUT", body: JSON.stringify({ ids }) });
          showToast("Project order updated.");
          await refreshAll();
        });
      }
    }

    const searchIn = el("input", { type: "search", placeholder: "Search projects…", "aria-label": "Search projects" });
    searchIn.addEventListener("input", () => { query = searchIn.value; drawList(); });
    const statusSel = el("select", { "aria-label": "Filter by status" },
      el("option", { value: "all" }, "All statuses"),
      el("option", { value: "published" }, "Published"),
      el("option", { value: "draft" }, "Draft")
    );
    statusSel.addEventListener("change", () => { statusFilter = statusSel.value; drawList(); });
    const sortSel = el("select", { "aria-label": "Sort projects" },
      el("option", { value: "order" }, "Custom Order"),
      el("option", { value: "title" }, "Title A–Z"),
      el("option", { value: "newest" }, "Newest First")
    );
    sortSel.addEventListener("change", () => { sortBy = sortSel.value; drawList(); });

    const addBtn = el("button", { type: "button", class: "button button-primary" }, "+ Add Project");
    addBtn.addEventListener("click", () => openProjectModal(null));

    drawList();
    panelRoot.replaceChildren(
      el("div", { class: "panel-header" }, el("div", {}, el("p", { class: "section-kicker" }, "Portfolio Work"), el("h1", {}, "Manage Projects")), addBtn),
      el("div", { class: "toolbar" }, searchIn, statusSel, sortSel),
      listEl
    );
  }

  function renderSkillsPanel() {
    let query = "";
    let catFilter = "all";
    let sortBy = "order";
    const listEl = el("div", { class: "cms-list" });
    const categories = ["all", ...new Set((state.portfolio.skills || []).map((s) => s.category))];

    function openSkillModal(skill = null) {
      const isEdit = Boolean(skill);
      openEditorDialog(
        isEdit ? `Edit Skill: ${skill.name}` : "Add Skill",
        () => el(
          "div",
          { class: "contact-form" },
          fieldInput("sk-name", "Skill Name *", skill?.name, { required: true }),
          fieldInput("sk-cat", "Category *", skill?.category || "Machine Learning", { required: true }),
          fieldInput("sk-lvl", "Proficiency Level (0–100)", skill?.level ?? 85, { type: "number", min: "0", max: "100", required: true })
        ),
        async (publishNowFlag) => {
          const payload = {
            name: document.getElementById("sk-name").value.trim(),
            category: document.getElementById("sk-cat").value.trim(),
            level: Number(document.getElementById("sk-lvl").value),
            publishNow: publishNowFlag
          };
          if (isEdit) await apiFetch(`/api/admin/skills/${skill.id}`, { method: "PUT", body: JSON.stringify(payload) });
          else await apiFetch("/api/admin/skills", { method: "POST", body: JSON.stringify(payload) });
          showToast(publishNowFlag ? "Skill saved & published!" : "Skill saved as draft.");
        }
      );
    }

    function drawList() {
      let items = [...(state.portfolio.skills || [])];
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        items = items.filter((s) => s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q));
      }
      if (catFilter !== "all") items = items.filter((s) => s.category === catFilter);
      if (sortBy === "level") items.sort((a, b) => b.level - a.level);
      else if (sortBy === "name") items.sort((a, b) => a.name.localeCompare(b.name));

      listEl.replaceChildren(
        ...items.map((s, idx) => {
          const editBtn = el("button", { type: "button", class: "button button-secondary button-sm" }, "Edit");
          editBtn.addEventListener("click", () => openSkillModal(s));
          const delBtn = el("button", { type: "button", class: "button button-ghost button-sm" }, "Delete");
          delBtn.addEventListener("click", async () => {
            if (!(await confirmDelete(`Delete skill "${s.name}"?`))) return;
            await apiFetch(`/api/admin/skills/${s.id}`, { method: "DELETE" });
            showToast("Skill deleted.");
            await refreshAll();
          });
          const moves = sortBy === "order" && !query && catFilter === "all"
            ? makeMoveButtons(idx, items.length, async (delta) => {
                const ids = items.map((x) => x.id);
                const [m] = ids.splice(idx, 1);
                ids.splice(idx + delta, 0, m);
                await apiFetch("/api/admin/skills/reorder", { method: "PUT", body: JSON.stringify({ ids }) });
                await refreshAll();
              })
            : [];
          return el(
            "div",
            { class: "cms-row", "data-id": String(s.id) },
            el("div", { class: "cms-row-main" }, el("span", { class: "drag-grip", "aria-hidden": "true" }, "⋮⋮"), el("div", {}, el("strong", {}, `${s.name} (${s.level}%)`), el("p", {}, s.category))),
            el("div", { class: "cms-row-actions" }, moves, editBtn, delBtn)
          );
        })
      );
      if (sortBy === "order" && !query && catFilter === "all") {
        wireReorderList(listEl, async (ids) => {
          await apiFetch("/api/admin/skills/reorder", { method: "PUT", body: JSON.stringify({ ids }) });
          await refreshAll();
        });
      }
    }

    const searchIn = el("input", { type: "search", placeholder: "Search skills…" });
    searchIn.addEventListener("input", () => { query = searchIn.value; drawList(); });
    const catSel = el("select", {}, categories.map((c) => el("option", { value: c }, c === "all" ? "All categories" : c)));
    catSel.addEventListener("change", () => { catFilter = catSel.value; drawList(); });
    const sortSel = el("select", {},
      el("option", { value: "order" }, "Custom Order"),
      el("option", { value: "level" }, "Highest Level"),
      el("option", { value: "name" }, "Name A–Z")
    );
    sortSel.addEventListener("change", () => { sortBy = sortSel.value; drawList(); });

    const addBtn = el("button", { type: "button", class: "button button-primary" }, "+ Add Skill");
    addBtn.addEventListener("click", () => openSkillModal(null));

    drawList();
    panelRoot.replaceChildren(
      el("div", { class: "panel-header" }, el("div", {}, el("p", { class: "section-kicker" }, "Capabilities"), el("h1", {}, "Manage Skills")), addBtn),
      el("div", { class: "toolbar" }, searchIn, catSel, sortSel),
      listEl
    );
  }

  // Generic CRUD List Panel for Experiences, Education, Certifications, Achievements, Services, Testimonials
  function renderGenericCrudPanel({ kicker, heading, items, endpoint, labelFn, subFn, fieldsSpec, toPayload }) {
    let query = "";
    const listEl = el("div", { class: "cms-list" });

    function openModal(item = null) {
      const isEdit = Boolean(item);
      openEditorDialog(
        isEdit ? `Edit ${heading}` : `Add ${heading}`,
        () => {
          const wrap = el("div", { class: "contact-form" });
          for (const f of fieldsSpec(item)) {
            if (f.kind === "upload") wrap.appendChild(fieldUploadInput(f.id, f.label, f.value, f.accept));
            else if (f.kind === "select") {
              const sel = el("select", { id: f.id }, f.options.map((o) => el("option", { value: o.value, selected: o.value === f.value }, o.label)));
              wrap.appendChild(el("div", { class: "form-field" }, el("label", { for: f.id }, f.label), sel));
            } else {
              wrap.appendChild(fieldInput(f.id, f.label, f.value, f.opts));
            }
          }
          return wrap;
        },
        async (publishNowFlag) => {
          const payload = { ...toPayload(), publishNow: publishNowFlag };
          if (isEdit) await apiFetch(`${endpoint}/${item.id}`, { method: "PUT", body: JSON.stringify(payload) });
          else await apiFetch(endpoint, { method: "POST", body: JSON.stringify(payload) });
          showToast(publishNowFlag ? "Saved & published!" : "Saved as draft.");
        }
      );
    }

    function drawList() {
      const q = query.trim().toLowerCase();
      const filtered = q
        ? items.filter((it) => `${labelFn(it)} ${subFn(it)}`.toLowerCase().includes(q))
        : items;

      listEl.replaceChildren(
        ...filtered.map((it, idx) => {
          const editBtn = el("button", { type: "button", class: "button button-secondary button-sm" }, "Edit");
          editBtn.addEventListener("click", () => openModal(it));
          const delBtn = el("button", { type: "button", class: "button button-ghost button-sm" }, "Delete");
          delBtn.addEventListener("click", async () => {
            if (!(await confirmDelete(`Delete "${labelFn(it)}"?`))) return;
            await apiFetch(`${endpoint}/${it.id}`, { method: "DELETE" });
            showToast("Deleted.");
            await refreshAll();
          });
          const moves = !q
            ? makeMoveButtons(idx, filtered.length, async (delta) => {
                const ids = items.map((x) => x.id);
                const [m] = ids.splice(idx, 1);
                ids.splice(idx + delta, 0, m);
                await apiFetch(`${endpoint}/reorder`, { method: "PUT", body: JSON.stringify({ ids }) });
                await refreshAll();
              })
            : [];
          return el(
            "div",
            { class: "cms-row", "data-id": String(it.id) },
            el("div", { class: "cms-row-main" }, el("span", { class: "drag-grip", "aria-hidden": "true" }, "⋮⋮"), el("div", {}, el("strong", {}, labelFn(it)), el("p", {}, subFn(it)))),
            el("div", { class: "cms-row-actions" }, moves, editBtn, delBtn)
          );
        })
      );

      if (!q) {
        wireReorderList(listEl, async (ids) => {
          await apiFetch(`${endpoint}/reorder`, { method: "PUT", body: JSON.stringify({ ids }) });
          await refreshAll();
        });
      }
    }

    const searchIn = el("input", { type: "search", placeholder: `Search ${heading.toLowerCase()}…` });
    searchIn.addEventListener("input", () => { query = searchIn.value; drawList(); });
    const addBtn = el("button", { type: "button", class: "button button-primary" }, `+ Add ${heading}`);
    addBtn.addEventListener("click", () => openModal(null));

    drawList();
    panelRoot.replaceChildren(
      el("div", { class: "panel-header" }, el("div", {}, el("p", { class: "section-kicker" }, kicker), el("h1", {}, `Manage ${heading}`)), addBtn),
      el("div", { class: "toolbar" }, searchIn),
      filteredEmptyNote(items.length, listEl)
    );
  }

  function filteredEmptyNote(count, listEl) {
    return count > 0 ? listEl : el("div", { class: "card" }, el("p", {}, "No entries yet. Click the Add button above to create one."));
  }

  function renderMediaPanel() {
    const fileInput = el("input", { type: "file", accept: "image/*,video/mp4,video/webm,application/pdf", multiple: true, hidden: true });
    const uploadBtn = el("button", { type: "button", class: "button button-primary" }, "+ Upload Media / PDF");
    uploadBtn.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", async () => {
      for (const f of fileInput.files) {
        await uploadSingleFile(f);
      }
      showToast("Media uploaded!");
      fileInput.value = "";
      await refreshAll();
    });

    const grid = el(
      "div",
      { class: "media-grid" },
      state.media.map((m) => {
        const preview = m.kind === "image"
          ? el("img", { src: m.url, alt: m.original_name })
          : m.kind === "video"
          ? el("video", { src: m.url, controls: true })
          : el("div", { class: "card", style: "text-align:center;" }, el("strong", {}, "PDF Document"));
        const copyBtn = el("button", { type: "button", class: "button button-secondary button-sm" }, "Copy URL");
        copyBtn.addEventListener("click", async () => {
          await navigator.clipboard.writeText(m.url);
          showToast(`Copied ${m.url}`);
        });
        const delBtn = el("button", { type: "button", class: "button button-ghost button-sm" }, "Delete");
        delBtn.addEventListener("click", async () => {
          if (!(await confirmDelete(`Delete "${m.original_name}" from disk?`))) return;
          await apiFetch(`/api/admin/media/${m.id}`, { method: "DELETE" });
          showToast("Media deleted.");
          await refreshAll();
        });
        return el(
          "article",
          { class: "card media-card" },
          preview,
          el("strong", {}, m.original_name),
          el("p", {}, `${m.kind} · ${(m.size_bytes / 1024).toFixed(1)} KB`),
          el("div", { class: "cms-row-actions" }, copyBtn, delBtn)
        );
      })
    );

    panelRoot.replaceChildren(
      el("div", { class: "panel-header" }, el("div", {}, el("p", { class: "section-kicker" }, "Assets"), el("h1", {}, "Media Library")), el("div", { class: "upload-row" }, uploadBtn, fileInput)),
      state.media.length ? grid : el("div", { class: "card" }, el("p", {}, "No uploaded files yet."))
    );
  }

  function renderMessagesPanel() {
    let filter = "all";
    const listEl = el("div", { class: "cms-list" });
    const ef = state.emailForwarding;
    const efNote = ef?.configured
      ? `Email forwarding is active: new submissions are saved here and emailed to ${ef.notify_email}.`
      : "Email forwarding is not configured yet — contact form submissions are saved here in the Admin Inbox. To also receive them in your Gmail inbox, configure Gmail SMTP under Backup & Security.";

    const goSettingsBtn = !ef?.configured
      ? el("button", { type: "button", class: "button button-secondary button-sm" }, "Configure Email Forwarding")
      : null;
    if (goSettingsBtn) {
      goSettingsBtn.addEventListener("click", () => {
        activePanel = "settings";
        document.querySelectorAll(".nav-tab").forEach((t) => t.classList.toggle("active", t.dataset.panel === "settings"));
        renderActivePanel();
      });
    }

    function draw() {
      const items = filter === "unread" ? state.messages.filter((m) => !m.is_read) : state.messages;
      listEl.replaceChildren(
        ...items.map((m) => {
          const toggleBtn = el("button", { type: "button", class: "button button-secondary button-sm" }, m.is_read ? "Mark Unread" : "Mark Read");
          toggleBtn.addEventListener("click", async () => {
            await apiFetch(`/api/admin/messages/${m.id}`, {
              method: "PATCH",
              body: JSON.stringify({ is_read: !m.is_read })
            });
            await refreshAll();
          });
          const delBtn = el("button", { type: "button", class: "button button-ghost button-sm" }, "Delete");
          delBtn.addEventListener("click", async () => {
            if (!(await confirmDelete(`Delete message from ${m.name}?`))) return;
            await apiFetch(`/api/admin/messages/${m.id}`, { method: "DELETE" });
            showToast("Message deleted.");
            await refreshAll();
          });
          return el(
            "article",
            { class: "card" },
            el(
              "div",
              { class: "card-top" },
              el(
                "div",
                {},
                el("h3", {}, `${m.subject || "Portfolio Inquiry"} ${m.is_read ? "" : "· NEW"}`),
                el("p", {}, `${m.name} (${m.email})`)
              ),
              el(
                "div",
                { class: "cms-row-actions" },
                el("span", { class: "date-pill" }, m.email_status === "sent" ? "Emailed" : "Inbox Only"),
                el("span", { class: "date-pill" }, m.created_at.slice(0, 10))
              )
            ),
            el("p", { class: "about-bio", style: "margin-block-end: 1rem;" }, m.message),
            el("div", { class: "cms-row-actions" }, toggleBtn, delBtn)
          );
        })
      );
    }

    const sel = el("select", {}, el("option", { value: "all" }, "All Messages"), el("option", { value: "unread" }, "Unread Only"));
    sel.addEventListener("change", () => { filter = sel.value; draw(); });
    draw();

    panelRoot.replaceChildren(
      el("div", { class: "panel-header" }, el("div", {}, el("p", { class: "section-kicker" }, "Inbox"), el("h1", {}, "Contact Form Messages"))),
      el("div", { class: "card", style: "margin-block-end: 1rem; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.75rem;" }, el("p", {}, efNote), goSettingsBtn),
      el("div", { class: "toolbar" }, sel),
      state.messages.length ? listEl : el("div", { class: "card" }, el("p", {}, "No contact messages yet."))
    );
  }

  function renderSettingsPanel() {
    const backupBtn = el("a", { href: "/api/admin/backup", class: "button button-primary" }, "Download JSON Backup");
    const restoreFile = el("input", { type: "file", accept: "application/json", hidden: true });
    const restoreBtn = el("button", { type: "button", class: "button button-secondary" }, "Restore from Backup JSON");
    restoreBtn.addEventListener("click", () => restoreFile.click());
    restoreFile.addEventListener("change", async () => {
      const f = restoreFile.files?.[0];
      if (!f) return;
      if (!(await confirmDelete("Restoring a backup replaces current draft content. Continue?"))) {
        restoreFile.value = "";
        return;
      }
      try {
        const parsed = JSON.parse(await f.text());
        await apiFetch("/api/admin/restore", { method: "POST", body: JSON.stringify(parsed) });
        showToast("Backup restored into draft! Review and click Publish Live when ready.");
        await refreshAll();
      } catch (err) {
        showToast(err.message || "Invalid backup file.");
      }
      restoreFile.value = "";
    });

    const curPw = fieldInput("sec-cur", "Current Password *", "", { type: "password", required: true });
    const newPw = fieldInput("sec-new", "New Password (min 8 chars) *", "", { type: "password", required: true });
    const pwStatus = el("p", { class: "form-status" });
    const pwForm = el(
      "form",
      { class: "card contact-form" },
      el("h2", {}, "Change Admin Password"),
      curPw,
      newPw,
      el("button", { type: "submit", class: "button button-primary" }, "Update Password"),
      pwStatus
    );
    pwForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      pwStatus.textContent = "";
      try {
        const res = await apiFetch("/api/auth/change-password", {
          method: "POST",
          body: JSON.stringify({
            currentPassword: document.getElementById("sec-cur").value,
            newPassword: document.getElementById("sec-new").value
          })
        });
        pwForm.reset();
        pwStatus.textContent = res.message;
        pwStatus.className = "form-status success";
        showToast("Admin password updated.");
      } catch (err) {
        pwStatus.textContent = err.message;
        pwStatus.className = "form-status error";
      }
    });

    // SMTP Email Notification settings
    const s = state.smtp || {};
    const smtpHost = fieldInput("smtp-host", "SMTP Host", s.host || "smtp.gmail.com", { required: true });
    const smtpPort = fieldInput("smtp-port", "SMTP Port", s.port || 465, { type: "number", required: true });
    const smtpUser = fieldInput("smtp-user", "Sender Email (Gmail address) *", s.user || state.portfolio?.profile?.email || "", { type: "email", required: true });
    const smtpPass = fieldInput("smtp-pass", s.has_pass ? "Gmail App Password (leave blank to keep existing)" : "Gmail App Password *", "", { type: "password" });
    const smtpTo = fieldInput("smtp-to", "Receive Notifications At *", s.notify_email || state.portfolio?.profile?.email || "", { type: "email", required: true });
    const smtpStatus = el("p", { class: "form-status" });
    const testMailBtn = el("button", { type: "button", class: "button button-secondary" }, "Send Test Email");

    testMailBtn.addEventListener("click", async () => {
      smtpStatus.textContent = "";
      testMailBtn.disabled = true;
      testMailBtn.textContent = "Sending…";
      try {
        const res = await apiFetch("/api/admin/smtp/test", { method: "POST" });
        smtpStatus.textContent = res.message;
        smtpStatus.className = "form-status success";
        showToast(res.message);
      } catch (err) {
        smtpStatus.textContent = err.message;
        smtpStatus.className = "form-status error";
      } finally {
        testMailBtn.disabled = false;
        testMailBtn.textContent = "Send Test Email";
      }
    });

    const smtpForm = el(
      "form",
      { class: "card contact-form", style: "margin-block-start: 1.25rem;" },
      el("h2", {}, "Email Notifications (Forward Contact Messages to Gmail)"),
      el("p", {}, "For Gmail, enable 2-Step Verification on your Google Account and generate a 16-character App Password, then paste it below."),
      el("div", { class: "form-grid-2" }, smtpHost, smtpPort, smtpUser, smtpPass),
      smtpTo,
      el("div", { class: "upload-row" }, el("button", { type: "submit", class: "button button-primary" }, "Save Email Settings"), testMailBtn),
      smtpStatus
    );

    smtpForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      smtpStatus.textContent = "";
      try {
        const portVal = Number(document.getElementById("smtp-port").value || 465);
        const res = await apiFetch("/api/admin/smtp", {
          method: "PUT",
          body: JSON.stringify({
            host: document.getElementById("smtp-host").value.trim(),
            port: portVal,
            secure: portVal === 465,
            user: document.getElementById("smtp-user").value.trim(),
            pass: document.getElementById("smtp-pass").value,
            notify_email: document.getElementById("smtp-to").value.trim()
          })
        });
        smtpStatus.textContent = res.message;
        smtpStatus.className = "form-status success";
        showToast("Email forwarding settings saved.");
        await refreshAll();
      } catch (err) {
        smtpStatus.textContent = err.message;
        smtpStatus.className = "form-status error";
      }
    });

    panelRoot.replaceChildren(
      el("div", { class: "panel-header" }, el("div", {}, el("p", { class: "section-kicker" }, "Maintenance"), el("h1", {}, "Backup, Security & Email Notifications"))),
      el(
        "div",
        { class: "analytics-grid" },
        el(
          "div",
          { class: "card contact-form" },
          el("h2", {}, "Portfolio Backup & Restore"),
          el("p", {}, "Export your complete portfolio database as JSON or restore from a previous backup."),
          el("div", { class: "upload-row" }, backupBtn, restoreBtn, restoreFile)
        ),
        pwForm
      ),
      smtpForm
    );
  }

  function renderActivePanel() {
    if (!state.portfolio) return;
    switch (activePanel) {
      case "overview":
        renderOverview();
        break;
      case "profile":
        renderProfilePanel();
        break;
      case "sections":
        renderSectionsPanel();
        break;
      case "projects":
        renderProjectsPanel();
        break;
      case "skills":
        renderSkillsPanel();
        break;
      case "experiences":
        renderGenericCrudPanel({
          kicker: "Career",
          heading: "Work Experience",
          items: state.portfolio.experiences || [],
          endpoint: "/api/admin/experiences",
          labelFn: (e) => `${e.role} — ${e.company}`,
          subFn: (e) => `${e.period}${e.location ? ` · ${e.location}` : ""} · ${e.status}`,
          fieldsSpec: (e) => [
            { id: "ex-role", label: "Role / Title *", value: e?.role, opts: { required: true } },
            { id: "ex-comp", label: "Company *", value: e?.company, opts: { required: true } },
            { id: "ex-loc", label: "Location / Mode", value: e?.location },
            { id: "ex-per", label: "Period *", value: e?.period, opts: { required: true } },
            { id: "ex-hl", label: "Highlights (one per line)", value: (e?.highlights || []).join("\n"), opts: { type: "textarea" } },
            { id: "ex-tags", label: "Tags (comma separated)", value: (e?.tags || []).join(", ") },
            { id: "ex-stat", kind: "select", label: "Status", value: e?.status || "published", options: [{ value: "published", label: "Published" }, { value: "draft", label: "Draft" }] }
          ],
          toPayload: () => ({
            role: document.getElementById("ex-role").value.trim(),
            company: document.getElementById("ex-comp").value.trim(),
            location: document.getElementById("ex-loc").value.trim(),
            period: document.getElementById("ex-per").value.trim(),
            highlights: document.getElementById("ex-hl").value,
            tags: document.getElementById("ex-tags").value,
            status: document.getElementById("ex-stat").value
          })
        });
        break;
      case "education":
        renderGenericCrudPanel({
          kicker: "Academics",
          heading: "Education",
          items: state.portfolio.education || [],
          endpoint: "/api/admin/education",
          labelFn: (e) => e.degree,
          subFn: (e) => `${e.institution} · ${e.period} · ${e.score}`,
          fieldsSpec: (e) => [
            { id: "ed-deg", label: "Degree / Program *", value: e?.degree, opts: { required: true } },
            { id: "ed-inst", label: "Institution *", value: e?.institution, opts: { required: true } },
            { id: "ed-loc", label: "Location", value: e?.location },
            { id: "ed-per", label: "Period *", value: e?.period, opts: { required: true } },
            { id: "ed-score", label: "CGPA / Percentage", value: e?.score },
            { id: "ed-desc", label: "Description", value: e?.description, opts: { type: "textarea" } }
          ],
          toPayload: () => ({
            degree: document.getElementById("ed-deg").value.trim(),
            institution: document.getElementById("ed-inst").value.trim(),
            location: document.getElementById("ed-loc").value.trim(),
            period: document.getElementById("ed-per").value.trim(),
            score: document.getElementById("ed-score").value.trim(),
            description: document.getElementById("ed-desc").value.trim()
          })
        });
        break;
      case "certifications":
        renderGenericCrudPanel({
          kicker: "Credentials",
          heading: "Certifications",
          items: state.portfolio.certifications || [],
          endpoint: "/api/admin/certifications",
          labelFn: (c) => c.title,
          subFn: (c) => `${c.issuer}${c.date_label ? ` · ${c.date_label}` : ""}`,
          fieldsSpec: (c) => [
            { id: "ce-title", label: "Title *", value: c?.title, opts: { required: true } },
            { id: "ce-iss", label: "Issuer *", value: c?.issuer, opts: { required: true } },
            { id: "ce-date", label: "Date", value: c?.date_label },
            { id: "ce-url", label: "Credential URL", value: c?.credential_url, opts: { type: "url" } }
          ],
          toPayload: () => ({
            title: document.getElementById("ce-title").value.trim(),
            issuer: document.getElementById("ce-iss").value.trim(),
            date_label: document.getElementById("ce-date").value.trim(),
            credential_url: document.getElementById("ce-url").value.trim()
          })
        });
        break;
      case "achievements":
        renderGenericCrudPanel({
          kicker: "Honors",
          heading: "Achievements",
          items: state.portfolio.achievements || [],
          endpoint: "/api/admin/achievements",
          labelFn: (a) => a.title,
          subFn: (a) => [a.organization, a.year].filter(Boolean).join(" · "),
          fieldsSpec: (a) => [
            { id: "ac-title", label: "Achievement Title *", value: a?.title, opts: { required: true } },
            { id: "ac-org", label: "Organization / Event", value: a?.organization },
            { id: "ac-year", label: "Year / Period", value: a?.year },
            { id: "ac-desc", label: "Description", value: a?.description, opts: { type: "textarea" } }
          ],
          toPayload: () => ({
            title: document.getElementById("ac-title").value.trim(),
            organization: document.getElementById("ac-org").value.trim(),
            year: document.getElementById("ac-year").value.trim(),
            description: document.getElementById("ac-desc").value.trim()
          })
        });
        break;
      case "services":
        renderGenericCrudPanel({
          kicker: "Offerings",
          heading: "Services",
          items: state.portfolio.services || [],
          endpoint: "/api/admin/services",
          labelFn: (s) => s.title,
          subFn: (s) => `${s.status} · ${(s.tags || []).join(", ")}`,
          fieldsSpec: (s) => [
            { id: "sr-title", label: "Service Title *", value: s?.title, opts: { required: true } },
            { id: "sr-desc", label: "Description *", value: s?.description, opts: { type: "textarea", required: true } },
            { id: "sr-icon", kind: "select", label: "Icon", value: s?.icon || "cpu", options: [{ value: "cpu", label: "AI / ML Chip" }, { value: "chart", label: "Analytics Chart" }, { value: "sparkles", label: "Deep Learning / Vision" }, { value: "database", label: "Data / SQL" }] },
            { id: "sr-tags", label: "Tags (comma separated)", value: (s?.tags || []).join(", ") },
            { id: "sr-stat", kind: "select", label: "Status", value: s?.status || "published", options: [{ value: "published", label: "Published" }, { value: "draft", label: "Draft" }] }
          ],
          toPayload: () => ({
            title: document.getElementById("sr-title").value.trim(),
            description: document.getElementById("sr-desc").value.trim(),
            icon: document.getElementById("sr-icon").value,
            tags: document.getElementById("sr-tags").value,
            status: document.getElementById("sr-stat").value
          })
        });
        break;
      case "testimonials":
        renderGenericCrudPanel({
          kicker: "Social Proof",
          heading: "Testimonials",
          items: state.portfolio.testimonials || [],
          endpoint: "/api/admin/testimonials",
          labelFn: (t) => t.author_name,
          subFn: (t) => `${[t.author_role, t.company].filter(Boolean).join(" · ")} (${t.status})`,
          fieldsSpec: (t) => [
            { id: "ts-name", label: "Author Name *", value: t?.author_name, opts: { required: true } },
            { id: "ts-role", label: "Role / Title", value: t?.author_role },
            { id: "ts-comp", label: "Company", value: t?.company },
            { id: "ts-quote", label: "Quote *", value: t?.quote, opts: { type: "textarea", required: true } },
            { id: "ts-avatar", kind: "upload", label: "Author Avatar", value: t?.avatar_url, accept: "image/*" },
            { id: "ts-rating", label: "Rating (1–5)", value: t?.rating ?? 5, opts: { type: "number", min: "1", max: "5" } },
            { id: "ts-stat", kind: "select", label: "Status", value: t?.status || "published", options: [{ value: "published", label: "Published" }, { value: "draft", label: "Draft" }] }
          ],
          toPayload: () => ({
            author_name: document.getElementById("ts-name").value.trim(),
            author_role: document.getElementById("ts-role").value.trim(),
            company: document.getElementById("ts-comp").value.trim(),
            quote: document.getElementById("ts-quote").value.trim(),
            avatar_url: document.getElementById("ts-avatar").value.trim(),
            rating: Number(document.getElementById("ts-rating").value || 5),
            status: document.getElementById("ts-stat").value
          })
        });
        break;
      case "media":
        renderMediaPanel();
        break;
      case "messages":
        renderMessagesPanel();
        break;
      case "settings":
        renderSettingsPanel();
        break;
    }
  }

  // --- Boot ---
  async function boot() {
    try {
      const me = await apiFetch("/api/auth/me");
      if (me.authenticated) {
        showDashboard();
        await refreshAll();
      } else {
        showLogin();
      }
    } catch {
      showLogin();
    }
  }

  boot();
})();
