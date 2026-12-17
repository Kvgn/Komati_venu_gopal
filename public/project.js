(() => {
  "use strict";

  const STORAGE_KEY = "color-scheme";
  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  const themeToggle = document.getElementById("theme-toggle");
  const root = document.getElementById("project-root");
  const isPreview = new URLSearchParams(window.location.search).get("preview") === "1";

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
    });
  }

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") node.className = v;
      else if (k === "controls") node.controls = Boolean(v);
      else node.setAttribute(k, v === true ? "" : String(v));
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

  async function init() {
    const slug = decodeURIComponent(window.location.pathname.replace(/^\/projects\//, "").replace(/\/$/, ""));
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(slug)}${isPreview ? "?preview=1" : ""}`);
      if (!res.ok) throw new Error("Project not found.");
      const { project, profile } = await res.json();

      document.title = `${project.title} — ${profile?.name || "Portfolio"}`;
      const brandName = document.getElementById("brand-name");
      const footerCopy = document.getElementById("footer-copy");
      if (brandName && profile?.name) brandName.textContent = profile.name;
      if (footerCopy && profile?.name) footerCopy.textContent = `${profile.name} · Portfolio`;

      const actions = [];
      if (project.github_url) {
        actions.push(
          el("a", { href: project.github_url, target: "_blank", rel: "noopener noreferrer", class: "button button-primary" }, "View Source on GitHub")
        );
      }
      if (project.demo_url) {
        actions.push(
          el("a", { href: project.demo_url, target: "_blank", rel: "noopener noreferrer", class: "button button-secondary" }, "Open Live Demo")
        );
      }
      actions.push(el("a", { href: isPreview ? "/?preview=1#projects" : "/#projects", class: "button button-ghost" }, "All Projects"));

      const mediaNodes = [];
      if (project.thumbnail_url) {
        mediaNodes.push(
          el("div", { class: "project-detail-media" },
            el("img", { src: project.thumbnail_url, alt: `${project.title} cover`, fetchpriority: "high" })
          )
        );
      }
      if (project.video_url) {
        const video = el("video", { controls: true, width: "960", height: "540" });
        video.appendChild(el("source", { src: project.video_url }));
        mediaNodes.push(el("div", { class: "project-detail-media" }, video));
      }

      const galleryNodes = (project.gallery || []).length > 0
        ? el(
            "section",
            { class: "card", style: "margin-block-start: 1.5rem;" },
            el("h2", {}, "Project Gallery"),
            el(
              "div",
              { class: "project-gallery" },
              project.gallery.map((url, idx) =>
                el("img", { src: url, alt: `${project.title} screenshot ${idx + 1}`, loading: "lazy" })
              )
            )
          )
        : null;

      root.replaceChildren(
        el(
          "article",
          {},
          el(
            "header",
            { class: "project-detail-header" },
            el(
              "div",
              { class: "project-meta" },
              el("span", { class: "project-domain" }, project.category),
              project.badge ? el("span", { class: "project-award" }, project.badge) : null
            ),
            el("h1", { id: "project-title", tabindex: "-1" }, project.title),
            el("p", { class: "hero-lead" }, project.summary),
            el("div", { class: "hero-cta" }, actions)
          ),
          ...mediaNodes,
          el(
            "section",
            { class: "card" },
            el("h2", {}, "Overview & Architecture"),
            el("p", { class: "about-bio", style: "margin-block-start: 0.85rem;" }, project.description || project.summary),
            (project.highlights || []).length > 0
              ? [
                  el("h3", { style: "margin-block: 1.4rem 0.65rem;" }, "Key Implementation Highlights"),
                  el("ul", { class: "bullet-list" }, project.highlights.map((h) => el("li", {}, h)))
                ]
              : null,
            el("h3", { style: "margin-block: 1.4rem 0.65rem;" }, "Technologies Used"),
            el("ul", { class: "tag-list" }, (project.tech_stack || []).map((t) => el("li", {}, t)))
          ),
          galleryNodes
        )
      );

      if (!isPreview) {
        fetch("/api/visits", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            path: window.location.pathname,
            project_slug: project.slug,
            referrer: document.referrer || ""
          })
        }).catch(() => {});
      }
    } catch (err) {
      root.replaceChildren(
        el(
          "div",
          { class: "card error-box", style: "margin-inline: auto;" },
          el("p", { class: "section-kicker" }, "Not Found"),
          el("h1", {}, "Project Unavailable"),
          el("p", { class: "project-summary" }, err.message),
          el("a", { href: "/", class: "button button-primary" }, "Back to Portfolio")
        )
      );
    }
  }

  init();
})();
