(() => {
  "use strict";

  const STORAGE_KEY = "color-scheme";
  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  const themeToggle = document.getElementById("theme-toggle");
  const liveStatus = document.getElementById("live-status");
  const toastEl = document.getElementById("toast");
  const sectionsContainer = document.getElementById("portfolio-sections");
  const navListEl = document.getElementById("primary-nav-list");
  const previewBanner = document.getElementById("preview-banner");
  const isPreview = new URLSearchParams(window.location.search).get("preview") === "1";

  let toastTimer = null;
  let currentPortfolio = null;

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") node.className = v;
      else if (k === "style" && typeof v === "object") Object.assign(node.style, v);
      else if (k.startsWith("data-") || k.startsWith("aria-") || k === "role" || k === "id" || k === "type" || k === "href" || k === "src" || k === "alt" || k === "target" || k === "rel" || k === "download" || k === "for" || k === "name" || k === "autocomplete" || k === "inputmode" || k === "placeholder" || k === "minlength" || k === "maxlength" || k === "tabindex" || k === "loading" || k === "fetchpriority") {
        node.setAttribute(k, v === true ? "" : String(v));
      } else if (k === "required" || k === "hidden" || k === "controls") {
        node[k] = Boolean(v);
      } else {
        node.setAttribute(k, String(v));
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

  function svgEl(viewBox, pathD, size = 20) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", viewBox);
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    for (const d of Array.isArray(pathD) ? pathD : [pathD]) {
      const p = document.createElementNS(ns, "path");
      p.setAttribute("d", d);
      svg.appendChild(p);
    }
    return svg;
  }

  function announce(message) {
    if (!liveStatus) return;
    liveStatus.textContent = "";
    requestAnimationFrame(() => {
      liveStatus.textContent = message;
    });
  }

  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 3400);
    announce(message);
  }

  // --- Theme toggle ---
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
        try {
          localStorage.setItem(STORAGE_KEY, target);
        } catch {}
        colorSchemeMeta.content = target;
      } else {
        try {
          localStorage.removeItem(STORAGE_KEY);
        } catch {}
        colorSchemeMeta.content = "light dark";
      }
      announce(`Switched to ${target} theme`);
    });

    window.addEventListener("storage", (e) => {
      if (e.key === STORAGE_KEY) {
        colorSchemeMeta.content = getStoredScheme() ?? "light dark";
      }
    });
  }

  // --- Neural graph SVG decorative graphic ---
  function createNeuralGraphSvg() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 320 130");
    svg.setAttribute("class", "neural-graph");
    svg.setAttribute("fill", "none");
    svg.setAttribute("aria-hidden", "true");
    const edges = [
      [42, 32, 128, 22], [42, 32, 128, 65], [42, 32, 128, 108],
      [42, 98, 128, 22], [42, 98, 128, 65], [42, 98, 128, 108],
      [128, 22, 214, 44], [128, 22, 214, 90],
      [128, 65, 214, 44], [128, 65, 214, 90],
      [128, 108, 214, 44], [128, 108, 214, 90],
      [214, 44, 282, 65], [214, 90, 282, 65]
    ];
    for (const [x1, y1, x2, y2] of edges) {
      const line = document.createElementNS(ns, "line");
      line.setAttribute("x1", String(x1));
      line.setAttribute("y1", String(y1));
      line.setAttribute("x2", String(x2));
      line.setAttribute("y2", String(y2));
      line.setAttribute("stroke", "currentColor");
      line.setAttribute("stroke-opacity", "0.35");
      line.setAttribute("stroke-width", "1.5");
      svg.appendChild(line);
    }
    const nodes = [
      [42, 32, 5], [42, 98, 5],
      [128, 22, 5.5], [128, 65, 6.5], [128, 108, 5.5],
      [214, 44, 6], [214, 90, 6],
      [282, 65, 7.5]
    ];
    for (const [cx, cy, r] of nodes) {
      const c = document.createElementNS(ns, "circle");
      c.setAttribute("cx", String(cx));
      c.setAttribute("cy", String(cy));
      c.setAttribute("r", String(r));
      c.setAttribute("fill", "currentColor");
      svg.appendChild(c);
    }
    return svg;
  }

  function serviceIconSvg(iconName) {
    switch (iconName) {
      case "chart":
        return svgEl("0 0 24 24", ["M3 3v18h18", "M18 17V9", "M13 17V5", "M8 17v-3"], 22);
      case "sparkles":
        return svgEl("0 0 24 24", ["M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"], 22);
      case "database":
        return svgEl("0 0 24 24", ["M12 3C7 3 3 4.8 3 7s4 4 9 4 9-1.8 9-4-4-4-9-4z", "M3 7v10c0 2.2 4 4 9 4s9-1.8 9-4V7", "M3 12c0 2.2 4 4 9 4s9-1.8 9-4"], 22);
      default:
        return svgEl("0 0 24 24", ["M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"], 22);
    }
  }

  // --- Section renderers ---
  function renderHero(data) {
    const p = data.profile || {};
    const ctaChildren = [
      el("a", { href: "#projects", class: "button button-primary" }, "Explore Projects"),
      el("a", { href: "#contact", class: "button button-secondary" }, "Contact Me")
    ];
    if (p.resume_pdf_url) {
      ctaChildren.push(
        el("a", { href: p.resume_pdf_url, download: "", class: "button button-ghost" }, "Download CV (PDF)")
      );
    } else {
      ctaChildren.push(
        el(
          "button",
          {
            type: "button",
            class: "button button-ghost",
            id: "hero-print-btn"
          },
          "Print / Save CV"
        )
      );
    }

    const left = el(
      "div",
      { class: "hero-copy" },
      el(
        "p",
        { class: "eyebrow" },
        el("span", { class: "status-dot", "aria-hidden": "true" }),
        `${p.availability_text || "Available for Opportunities"}${p.location ? ` · ${p.location}` : ""}`
      ),
      el("h1", { id: "hero-heading" }, p.name || "Portfolio"),
      p.title ? el("p", { class: "hero-title-role" }, p.title) : null,
      el("p", { class: "hero-lead" }, p.tagline || p.bio || ""),
      el("div", { class: "hero-cta" }, ctaChildren)
    );

    const highlights = Array.isArray(p.highlights) ? p.highlights : [];
    const mediaBox = p.profile_image_url
      ? el(
          "div",
          { class: "hero-profile-media" },
          el("img", {
            src: p.profile_image_url,
            alt: `${p.name || "Profile"} portrait`,
            class: "hero-avatar",
            width: "104",
            height: "104",
            fetchpriority: "high"
          }),
          el(
            "div",
            {},
            el("strong", {}, p.name || ""),
            p.location ? el("p", {}, p.location) : null
          )
        )
      : el("div", { class: "hero-visual", "aria-hidden": "true" }, createNeuralGraphSvg());

    const right = el(
      "aside",
      { class: "hero-card", "aria-label": "Profile highlights" },
      mediaBox,
      el(
        "dl",
        { class: "metrics-grid" },
        highlights.map((h) =>
          el(
            "div",
            { class: "metric-item" },
            el("dt", {}, h.label),
            el("dd", {}, h.value)
          )
        )
      )
    );

    const btn = left.querySelector("#hero-print-btn");
    if (btn) btn.addEventListener("click", () => window.print());

    return el(
      "section",
      { id: "hero", class: "hero section" },
      el("div", { class: "container hero-grid" }, left, right)
    );
  }

  function renderAbout(data, alt) {
    const p = data.profile || {};
    return el(
      "section",
      { id: "about", class: `section${alt ? " section-alt" : ""}` },
      el(
        "div",
        { class: "container" },
        el(
          "div",
          { class: "section-header reveal-item" },
          el("p", { class: "section-kicker" }, "Introduction"),
          el("h2", {}, "About Me")
        ),
        el(
          "div",
          { class: "card about-card reveal-item" },
          el("p", { class: "about-bio" }, p.bio || p.tagline || ""),
          el(
            "dl",
            { class: "about-facts" },
            p.location ? el("div", {}, el("dt", {}, "Location"), el("dd", {}, p.location)) : null,
            p.email ? el("div", {}, el("dt", {}, "Email"), el("dd", {}, p.email)) : null,
            p.phone ? el("div", {}, el("dt", {}, "Phone"), el("dd", {}, p.phone)) : null,
            p.availability_text
              ? el("div", {}, el("dt", {}, "Status"), el("dd", {}, p.availability_text))
              : null
          )
        )
      )
    );
  }

  function renderSkills(data, alt) {
    const skills = data.skills || [];
    const grouped = new Map();
    for (const s of skills) {
      const cat = s.category || "General";
      if (!grouped.has(cat)) grouped.set(cat, []);
      grouped.get(cat).push(s);
    }

    return el(
      "section",
      { id: "skills", class: `section${alt ? " section-alt" : ""}` },
      el(
        "div",
        { class: "container" },
        el(
          "div",
          { class: "section-header reveal-item" },
          el("p", { class: "section-kicker" }, "Technical Stack"),
          el("h2", {}, "Skills & Technologies")
        ),
        el(
          "div",
          { class: "skills-grid" },
          Array.from(grouped.entries()).map(([category, items]) =>
            el(
              "article",
              { class: "card skill-group reveal-item" },
              el("h3", {}, category),
              el(
                "ul",
                { class: "skill-meter-list" },
                items.map((item) => {
                  const lvl = Math.max(0, Math.min(100, Number(item.level) || 0));
                  return el(
                    "li",
                    { class: "skill-item" },
                    el(
                      "div",
                      { class: "skill-label-row" },
                      el("span", {}, item.name),
                      el("span", { class: "skill-percent" }, `${lvl}%`)
                    ),
                    el(
                      "div",
                      { class: "skill-bar", "aria-hidden": "true" },
                      el("span", { class: "skill-bar-fill", style: { "--level": `${lvl}%` } })
                    )
                  );
                })
              )
            )
          )
        )
      )
    );
  }

  function renderProjects(data, alt) {
    const projects = data.projects || [];
    const categories = ["All", ...new Set(projects.map((p) => p.category).filter(Boolean))];
    let activeCategory = "All";
    let searchTerm = "";

    const grid = el("div", { class: "projects-grid" });
    const filterBar = el("div", {
      class: "filter-bar",
      role: "group",
      "aria-label": "Filter projects by category"
    });
    const searchInput = el("input", {
      type: "search",
      class: "search-input",
      placeholder: "Filter by tech or keyword…",
      "aria-label": "Search projects by title or technology"
    });

    function applyFilter() {
      let visible = 0;
      const q = searchTerm.trim().toLowerCase();
      for (const card of grid.children) {
        const catMatch = activeCategory === "All" || card.dataset.category === activeCategory;
        const haystack = (card.dataset.search || "").toLowerCase();
        const textMatch = !q || haystack.includes(q);
        const show = catMatch && textMatch;
        card.hidden = !show;
        if (show) visible += 1;
      }
      announce(`Showing ${visible} project${visible === 1 ? "" : "s"}`);
    }

    categories.forEach((cat) => {
      const btn = el(
        "button",
        {
          type: "button",
          class: "filter-chip",
          "aria-pressed": cat === "All" ? "true" : "false"
        },
        cat === "All" ? `All (${projects.length})` : cat
      );
      btn.addEventListener("click", () => {
        activeCategory = cat;
        for (const chip of filterBar.children) {
          chip.setAttribute("aria-pressed", String(chip === btn));
        }
        applyFilter();
      });
      filterBar.appendChild(btn);
    });

    searchInput.addEventListener("input", () => {
      searchTerm = searchInput.value;
      applyFilter();
    });

    projects.forEach((project) => {
      const detailUrl = `/projects/${encodeURIComponent(project.slug)}${isPreview ? "?preview=1" : ""}`;
      const quickBtn = el(
        "button",
        { type: "button", class: "button button-secondary button-sm" },
        "Quick View",
        el("span", { class: "visually-hidden" }, ` for ${project.title}`)
      );
      quickBtn.addEventListener("click", () => openProjectDialog(project, detailUrl));

      const card = el(
        "article",
        {
          class: "card project-card reveal-item",
          "data-category": project.category || "",
          "data-search": [project.title, project.summary, project.category, ...(project.tech_stack || [])].join(" ")
        },
        project.thumbnail_url
          ? el(
              "div",
              { class: "project-thumb-wrap" },
              el("img", {
                src: project.thumbnail_url,
                alt: `${project.title} thumbnail`,
                class: "project-thumb",
                loading: "lazy",
                width: "640",
                height: "360"
              })
            )
          : null,
        el(
          "div",
          { class: "project-meta" },
          el("span", { class: "project-domain" }, project.category || "Project"),
          project.badge ? el("span", { class: "project-award" }, project.badge) : null
        ),
        el("h3", {}, project.title),
        el("p", { class: "project-summary" }, project.summary),
        el(
          "ul",
          { class: "tag-list", "aria-label": "Technologies" },
          (project.tech_stack || []).map((t) => el("li", {}, t))
        ),
        el(
          "div",
          { class: "card-actions" },
          el("a", { href: detailUrl, class: "button button-primary button-sm" }, "Case Study"),
          quickBtn,
          project.github_url
            ? el(
                "a",
                {
                  href: project.github_url,
                  target: "_blank",
                  rel: "noopener noreferrer",
                  class: "button button-ghost button-sm"
                },
                "GitHub"
              )
            : null,
          project.demo_url
            ? el(
                "a",
                {
                  href: project.demo_url,
                  target: "_blank",
                  rel: "noopener noreferrer",
                  class: "button button-ghost button-sm"
                },
                "Live Demo"
              )
            : null
        )
      );
      grid.appendChild(card);
    });

    return el(
      "section",
      { id: "projects", class: `section${alt ? " section-alt" : ""}` },
      el(
        "div",
        { class: "container" },
        el(
          "div",
          { class: "section-header section-header-row reveal-item" },
          el(
            "div",
            {},
            el("p", { class: "section-kicker" }, "Featured Work"),
            el("h2", {}, "Projects")
          ),
          el("div", { class: "project-controls" }, filterBar, searchInput)
        ),
        projects.length > 0
          ? grid
          : el("p", {}, "No published projects yet.")
      )
    );
  }

  function renderExperience(data, alt) {
    const items = data.experiences || [];
    return el(
      "section",
      { id: "experience", class: `section${alt ? " section-alt" : ""}` },
      el(
        "div",
        { class: "container" },
        el(
          "div",
          { class: "section-header reveal-item" },
          el("p", { class: "section-kicker" }, "Career Timeline"),
          el("h2", {}, "Work Experience")
        ),
        el(
          "ol",
          { class: "timeline" },
          items.map((exp) =>
            el(
              "li",
              { class: "timeline-item reveal-item" },
              el(
                "article",
                { class: "card experience-card" },
                el(
                  "div",
                  { class: "card-top" },
                  el(
                    "div",
                    {},
                    el("h3", {}, exp.role),
                    el(
                      "p",
                      { class: "org-name" },
                      exp.company,
                      exp.location ? el("span", { class: "badge-inline" }, exp.location) : null
                    )
                  ),
                  el("p", { class: "date-pill" }, exp.period)
                ),
                el(
                  "ul",
                  { class: "bullet-list" },
                  (exp.highlights || []).map((b) => el("li", {}, b))
                ),
                (exp.tags || []).length > 0
                  ? el(
                      "ul",
                      { class: "tag-list", "aria-label": "Focus areas" },
                      exp.tags.map((t) => el("li", {}, t))
                    )
                  : null
              )
            )
          )
        )
      )
    );
  }

  function renderEducation(data, alt) {
    const items = data.education || [];
    return el(
      "section",
      { id: "education", class: `section${alt ? " section-alt" : ""}` },
      el(
        "div",
        { class: "container" },
        el(
          "div",
          { class: "section-header reveal-item" },
          el("p", { class: "section-kicker" }, "Academic Background"),
          el("h2", {}, "Education")
        ),
        el(
          "div",
          { class: "cards-grid-3" },
          items.map((edu) =>
            el(
              "article",
              { class: "card reveal-item" },
              el("div", { class: "card-top" }, el("h3", {}, edu.degree), el("span", { class: "date-pill" }, edu.period)),
              el("p", { class: "org-name" }, `${edu.institution}${edu.location ? `, ${edu.location}` : ""}`),
              edu.score ? el("p", { class: "edu-card-score" }, edu.score) : null,
              edu.description ? el("p", { class: "project-summary" }, edu.description) : null
            )
          )
        )
      )
    );
  }

  function renderCertifications(data, alt) {
    const items = data.certifications || [];
    return el(
      "section",
      { id: "certifications", class: `section${alt ? " section-alt" : ""}` },
      el(
        "div",
        { class: "container" },
        el(
          "div",
          { class: "section-header reveal-item" },
          el("p", { class: "section-kicker" }, "Verified Learning"),
          el("h2", {}, "Certifications")
        ),
        el(
          "div",
          { class: "cards-grid-3" },
          items.map((cert) =>
            el(
              "article",
              { class: "card reveal-item" },
              el("h3", {}, cert.title),
              el("p", { class: "org-name" }, cert.issuer),
              cert.date_label ? el("p", { class: "project-summary" }, cert.date_label) : null,
              cert.credential_url
                ? el(
                    "div",
                    { class: "card-actions" },
                    el(
                      "a",
                      {
                        href: cert.credential_url,
                        target: "_blank",
                        rel: "noopener noreferrer",
                        class: "button button-secondary button-sm"
                      },
                      "View Credential"
                    )
                  )
                : null
            )
          )
        )
      )
    );
  }

  function renderAchievements(data, alt) {
    const items = data.achievements || [];
    return el(
      "section",
      { id: "achievements", class: `section${alt ? " section-alt" : ""}` },
      el(
        "div",
        { class: "container" },
        el(
          "div",
          { class: "section-header reveal-item" },
          el("p", { class: "section-kicker" }, "Honors & Leadership"),
          el("h2", {}, "Achievements")
        ),
        el(
          "div",
          { class: "cards-grid-3" },
          items.map((ach) =>
            el(
              "article",
              { class: "card reveal-item" },
              el(
                "div",
                { class: "card-top" },
                el("h3", {}, ach.title),
                ach.year ? el("span", { class: "date-pill" }, ach.year) : null
              ),
              ach.organization ? el("p", { class: "org-name" }, ach.organization) : null,
              ach.description ? el("p", { class: "project-summary" }, ach.description) : null
            )
          )
        )
      )
    );
  }

  function renderServices(data, alt) {
    const items = data.services || [];
    return el(
      "section",
      { id: "services", class: `section${alt ? " section-alt" : ""}` },
      el(
        "div",
        { class: "container" },
        el(
          "div",
          { class: "section-header reveal-item" },
          el("p", { class: "section-kicker" }, "What I Build"),
          el("h2", {}, "Services & Capabilities")
        ),
        el(
          "div",
          { class: "cards-grid-3" },
          items.map((srv) =>
            el(
              "article",
              { class: "card reveal-item" },
              el("div", { class: "service-icon", "aria-hidden": "true" }, serviceIconSvg(srv.icon)),
              el("h3", {}, srv.title),
              el("p", { class: "project-summary" }, srv.description),
              (srv.tags || []).length > 0
                ? el("ul", { class: "tag-list" }, srv.tags.map((t) => el("li", {}, t)))
                : null
            )
          )
        )
      )
    );
  }

  function renderTestimonials(data, alt) {
    const items = data.testimonials || [];
    if (items.length === 0 && !isPreview) return null;

    return el(
      "section",
      { id: "testimonials", class: `section${alt ? " section-alt" : ""}` },
      el(
        "div",
        { class: "container" },
        el(
          "div",
          { class: "section-header reveal-item" },
          el("p", { class: "section-kicker" }, "Endorsements"),
          el("h2", {}, "Testimonials")
        ),
        items.length === 0
          ? el("p", {}, "No testimonials added yet. Add testimonials from the Admin Dashboard.")
          : el(
              "div",
              { class: "cards-grid-3" },
              items.map((t) => {
                const stars = "★".repeat(Math.max(1, Math.min(5, Number(t.rating) || 5)));
                return el(
                  "article",
                  { class: "card project-card reveal-item" },
                  el("p", { class: "stars", "aria-label": `${t.rating} out of 5 stars` }, stars),
                  el("blockquote", { class: "testimonial-quote" }, `“${t.quote}”`),
                  el(
                    "div",
                    { class: "testimonial-author" },
                    t.avatar_url
                      ? el("img", {
                          src: t.avatar_url,
                          alt: t.author_name,
                          class: "testimonial-avatar",
                          width: "44",
                          height: "44"
                        })
                      : null,
                    el(
                      "div",
                      {},
                      el("strong", {}, t.author_name),
                      el(
                        "p",
                        {},
                        [t.author_role, t.company].filter(Boolean).join(" · ")
                      )
                    )
                  )
                );
              })
            )
      )
    );
  }

  function renderResume(data, alt) {
    const p = data.profile || {};
    const printBtn = el("button", { type: "button", class: "button button-secondary" }, "Print / Save Page as PDF");
    printBtn.addEventListener("click", () => window.print());

    return el(
      "section",
      { id: "resume", class: `section${alt ? " section-alt" : ""}` },
      el(
        "div",
        { class: "container" },
        el(
          "div",
          { class: "card resume-banner reveal-item" },
          el(
            "div",
            {},
            el("p", { class: "section-kicker" }, "Curriculum Vitae"),
            el("h2", {}, "Resume Download"),
            el(
              "p",
              { class: "project-summary" },
              p.resume_pdf_url
                ? "Download my latest PDF resume or print a clean copy directly from your browser."
                : "Print a clean PDF copy of my portfolio or upload a dedicated PDF resume via the Admin CMS."
            )
          ),
          el(
            "div",
            { class: "hero-cta" },
            p.resume_pdf_url
              ? el(
                  "a",
                  {
                    href: p.resume_pdf_url,
                    download: "",
                    class: "button button-primary"
                  },
                  "Download Resume PDF"
                )
              : null,
            printBtn
          )
        )
      )
    );
  }

  function renderContact(data, alt) {
    const p = data.profile || {};
    const socials = (p.social_links || []).filter((s) => s.url);

    function makeCopyBtn(value, label) {
      const btn = el("button", { type: "button", class: "copy-button" }, "Copy");
      btn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(value);
          showToast(`Copied ${label}: ${value}`);
        } catch {
          showToast(`${label}: ${value}`);
        }
      });
      return btn;
    }

    const formStatus = el("p", { class: "form-status", role: "status", "aria-live": "polite" });
    const nameInput = el("input", {
      id: "contact-name",
      name: "name",
      type: "text",
      autocomplete: "name",
      required: true,
      minlength: "2"
    });
    const nameErr = el("span", { id: "contact-name-err", class: "field-error" });
    nameInput.setAttribute("aria-describedby", "contact-name-err");

    const emailInput = el("input", {
      id: "contact-email",
      name: "email",
      type: "email",
      autocomplete: "email",
      inputmode: "email",
      autocorrect: "off",
      autocapitalize: "none",
      spellcheck: "false",
      required: true
    });
    const emailErr = el("span", { id: "contact-email-err", class: "field-error" });
    emailInput.setAttribute("aria-describedby", "contact-email-err");

    const subjectInput = el("input", {
      id: "contact-subject",
      name: "subject",
      type: "text",
      placeholder: "Role opportunity, collaboration, or project inquiry"
    });

    const msgInput = el("textarea", {
      id: "contact-message",
      name: "message",
      required: true,
      minlength: "10"
    });
    const msgErr = el("span", { id: "contact-message-err", class: "field-error" });
    msgInput.setAttribute("aria-describedby", "contact-message-err");

    const honeypot = el("input", {
      type: "text",
      name: "website",
      tabindex: "-1",
      "aria-hidden": "true",
      autocomplete: "off",
      class: "honeypot-field"
    });

    const submitBtn = el("button", { type: "submit", class: "button button-primary" }, "Send Message");

    [
      [nameInput, nameErr, (v) => (v.trim().length >= 2 ? "" : "Please enter your name (at least 2 characters).")],
      [emailInput, emailErr, (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? "" : "Please enter a valid email address.")],
      [msgInput, msgErr, (v) => (v.trim().length >= 10 ? "" : "Please enter a message of at least 10 characters.")]
    ].forEach(([field, errEl, validate]) => {
      field.addEventListener("input", () => {
        if (!validate(field.value)) {
          errEl.textContent = "";
          field.removeAttribute("aria-invalid");
        }
      });
      field.addEventListener("blur", () => {
        if (field.value.trim() !== "") {
          const msg = validate(field.value);
          errEl.textContent = msg;
          if (msg) field.setAttribute("aria-invalid", "true");
          else field.removeAttribute("aria-invalid");
        }
      });
    });

    const form = el(
      "form",
      { class: "card contact-form", novalidate: "novalidate" },
      el("h3", {}, "Send a Direct Message"),
      honeypot,
      el("div", { class: "form-field" }, el("label", { for: "contact-name" }, "Name *"), nameInput, nameErr),
      el("div", { class: "form-field" }, el("label", { for: "contact-email" }, "Email *"), emailInput, emailErr),
      el("div", { class: "form-field" }, el("label", { for: "contact-subject" }, "Subject"), subjectInput),
      el("div", { class: "form-field" }, el("label", { for: "contact-message" }, "Message *"), msgInput, msgErr),
      submitBtn,
      formStatus
    );

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      formStatus.textContent = "";
      formStatus.className = "form-status";

      const checks = [
        [nameInput, nameErr, nameInput.value.trim().length >= 2 ? "" : "Please enter your name (at least 2 characters)."],
        [emailInput, emailErr, /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput.value.trim()) ? "" : "Please enter a valid email address."],
        [msgInput, msgErr, msgInput.value.trim().length >= 10 ? "" : "Please enter a message of at least 10 characters."]
      ];

      let firstInvalid = null;
      for (const [field, errEl, errMsg] of checks) {
        errEl.textContent = errMsg;
        if (errMsg) {
          field.setAttribute("aria-invalid", "true");
          if (!firstInvalid) firstInvalid = field;
        } else {
          field.removeAttribute("aria-invalid");
        }
      }
      if (firstInvalid) {
        firstInvalid.focus();
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = "Sending…";

      try {
        const res = await fetch("/api/contact", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: nameInput.value.trim(),
            email: emailInput.value.trim(),
            subject: subjectInput.value.trim(),
            message: msgInput.value.trim(),
            website: honeypot.value
          })
        });
        const body = await res.json();
        if (!res.ok) {
          throw new Error(body.error || "Unable to send message.");
        }
        form.reset();
        formStatus.textContent = body.message || "Message sent!";
        formStatus.classList.add("success");
        showToast("Message sent successfully.");
      } catch (err) {
        formStatus.textContent = err.message;
        formStatus.classList.add("error");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Send Message";
      }
    });

    const infoCard = el(
      "div",
      { class: "card" },
      el("p", { class: "section-kicker" }, "Get in Touch"),
      el("h2", {}, "Contact Me"),
      el(
        "p",
        { class: "project-summary" },
        p.availability_text || "Open to full-time opportunities, internships, and technical collaborations."
      ),
      el(
        "div",
        { class: "contact-details" },
        p.email
          ? el(
              "div",
              { class: "contact-row" },
              el("span", { class: "contact-label" }, "Email"),
              el(
                "div",
                { class: "contact-value-group" },
                el("a", { href: `mailto:${p.email}`, class: "contact-link" }, p.email),
                makeCopyBtn(p.email, "email address")
              )
            )
          : null,
        p.phone
          ? el(
              "div",
              { class: "contact-row" },
              el("span", { class: "contact-label" }, "Phone"),
              el(
                "div",
                { class: "contact-value-group" },
                el("a", { href: `tel:${p.phone.replace(/\s+/g, "")}`, class: "contact-link" }, p.phone),
                makeCopyBtn(p.phone, "phone number")
              )
            )
          : null,
        p.location
          ? el(
              "div",
              { class: "contact-row" },
              el("span", { class: "contact-label" }, "Location"),
              el("span", { class: "contact-text" }, p.location)
            )
          : null,
        socials.length > 0
          ? el(
              "div",
              { class: "contact-links", "aria-label": "Social media profiles" },
              socials.map((s) =>
                el(
                  "a",
                  {
                    href: s.url,
                    target: "_blank",
                    rel: "noopener noreferrer",
                    class: "button button-secondary button-sm"
                  },
                  s.platform
                )
              )
            )
          : null
      )
    );

    return el(
      "section",
      { id: "contact", class: `section${alt ? " section-alt" : ""}` },
      el("div", { class: "container contact-grid reveal-item" }, infoCard, form)
    );
  }

  // --- Quick Modal Dialog ---
  const projectDialog = document.getElementById("project-dialog");
  const dialogDomain = document.getElementById("dialog-domain");
  const dialogTitle = document.getElementById("dialog-title");
  const dialogMedia = document.getElementById("dialog-media");
  const dialogSummary = document.getElementById("dialog-summary");
  const dialogHighlights = document.getElementById("dialog-highlights");
  const dialogTags = document.getElementById("dialog-tags");
  const dialogFullLink = document.getElementById("dialog-full-link");

  function openProjectDialog(project, detailUrl) {
    if (!projectDialog) return;
    dialogDomain.textContent = project.badge ? `${project.category} · ${project.badge}` : project.category;
    dialogTitle.textContent = project.title;
    dialogSummary.textContent = project.description || project.summary;
    dialogFullLink.href = detailUrl;

    dialogMedia.replaceChildren();
    if (project.thumbnail_url) {
      dialogMedia.hidden = false;
      dialogMedia.appendChild(
        el("img", { src: project.thumbnail_url, alt: `${project.title} preview` })
      );
    } else {
      dialogMedia.hidden = true;
    }

    dialogHighlights.replaceChildren(
      ...(project.highlights || []).map((h) => el("li", {}, h))
    );
    dialogTags.replaceChildren(
      ...(project.tech_stack || []).map((t) => el("li", {}, t))
    );

    projectDialog.showModal();
  }

  if (projectDialog) {
    projectDialog.addEventListener("close", () => {
      projectDialog.returnValue = "";
    });
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      const outside = (e, d) => {
        const r = d.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOut = false;
      projectDialog.addEventListener("pointerdown", (e) => {
        pressedOut = outside(e, projectDialog);
      });
      projectDialog.addEventListener("pointerup", (e) => {
        if (pressedOut && outside(e, projectDialog)) projectDialog.close();
        pressedOut = false;
      });
    }
  }

  function setupScrollRevealFallback() {
    if (
      !CSS.supports("(animation-timeline: view()) and (animation-range: entry)") &&
      window.matchMedia("(prefers-reduced-motion: no-preference)").matches
    ) {
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              entry.target.classList.add("reveal-visible");
              entry.target.classList.remove("reveal-pending");
              observer.unobserve(entry.target);
            }
          }
        },
        { threshold: 0.1 }
      );
      document.querySelectorAll(".reveal-item").forEach((item) => {
        const rect = item.getBoundingClientRect();
        if (rect.top > window.innerHeight * 0.92) {
          item.classList.add("reveal-pending");
          observer.observe(item);
        }
      });
    }
  }

  const RENDERERS = {
    hero: renderHero,
    about: renderAbout,
    skills: renderSkills,
    projects: renderProjects,
    experience: renderExperience,
    education: renderEducation,
    certifications: renderCertifications,
    achievements: renderAchievements,
    services: renderServices,
    testimonials: renderTestimonials,
    resume: renderResume,
    contact: renderContact
  };

  function renderPortfolio(data) {
    currentPortfolio = data;
    const p = data.profile || {};
    document.title = p.seo_title || `${p.name || "Portfolio"} — ${p.title || ""}`;

    const brandName = document.getElementById("brand-name");
    const brandInitials = document.getElementById("brand-initials");
    const footerCopy = document.getElementById("footer-copy");
    if (brandName) brandName.textContent = p.name || "Portfolio";
    if (brandInitials) {
      const parts = String(p.name || "KV").trim().split(/\s+/);
      brandInitials.textContent = parts.slice(0, 2).map((w) => w[0]?.toUpperCase() || "").join("") || "KV";
    }
    if (footerCopy) {
      footerCopy.textContent = `${p.name || "Portfolio"} · ${p.title || ""}`;
    }

    if (previewBanner) {
      previewBanner.hidden = !data.preview;
    }

    const visibleSections = (data.sections || []).filter((s) => s.visible);
    const navKeys = new Set(["about", "skills", "projects", "experience", "education", "services", "contact"]);

    if (navListEl) {
      navListEl.replaceChildren(
        ...visibleSections
          .filter((s) => navKeys.has(s.section_key))
          .map((s) =>
            el("li", {}, el("a", { href: `#${s.section_key}` }, s.label.split("/")[0].trim()))
          )
      );
    }

    const nodes = [];
    let altFlag = false;
    for (const sec of visibleSections) {
      const renderer = RENDERERS[sec.section_key];
      if (!renderer) continue;
      const useAlt = sec.section_key === "hero" ? false : altFlag;
      const node = renderer(data, useAlt);
      if (node) {
        nodes.push(node);
        if (sec.section_key !== "hero") {
          altFlag = !altFlag;
        }
      }
    }

    sectionsContainer.replaceChildren(...nodes);
    setupScrollRevealFallback();
  }

  async function init() {
    try {
      const res = await fetch(`/api/portfolio${isPreview ? "?preview=1" : ""}`);
      if (!res.ok) throw new Error("Failed to load portfolio");
      const data = await res.json();
      renderPortfolio(data);

      if (!isPreview) {
        fetch("/api/visits", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path: "/", referrer: document.referrer || "" })
        }).catch(() => {});
      }
    } catch (err) {
      sectionsContainer.replaceChildren(
        el(
          "section",
          { class: "section" },
          el(
            "div",
            { class: "container card" },
            el("h1", {}, "Unable to load portfolio"),
            el("p", {}, err.message)
          )
        )
      );
    }
  }

  init();
})();
