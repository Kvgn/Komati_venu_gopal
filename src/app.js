"use strict";

require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const express = require("express");

const { createStore } = require("./store");
const { createPublicRouter } = require("./routes/public");
const { createAdminRouter } = require("./routes/admin");

const ROOT_DIR = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const TEMPLATES_DIR = path.join(ROOT_DIR, "templates");
const DATA_DIR = path.join(ROOT_DIR, "data");
const UPLOADS_DIR = path.join(ROOT_DIR, "uploads");
const SECRET_PATH = path.join(DATA_DIR, ".session-secret");

function resolveSessionSecret() {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return crypto
      .createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY)
      .update("kv-portfolio-session-fallback")
      .digest("hex");
  }
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(SECRET_PATH)) return fs.readFileSync(SECRET_PATH, "utf8").trim();
    const generated = crypto.randomBytes(48).toString("hex");
    fs.writeFileSync(SECRET_PATH, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(48).toString("hex");
  }
}

function escapeAttr(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeXml(str) {
  return escapeAttr(str).replace(/'/g, "&apos;");
}

function sendHtmlWithMeta(res, filePath, meta) {
  fs.readFile(filePath, "utf8", (err, html) => {
    if (err) {
      return res.status(500).send("Unable to load page.");
    }
    const output = html
      .replace(/__PAGE_TITLE__/g, escapeAttr(meta.title))
      .replace(/__PAGE_DESCRIPTION__/g, escapeAttr(meta.description))
      .replace(/__OG_IMAGE__/g, escapeAttr(meta.image || ""))
      .replace(/__CANONICAL_URL__/g, escapeAttr(meta.url || ""));
    res.type("html").send(output);
  });
}

function createApp() {
  const sessionSecret = resolveSessionSecret();
  const store = createStore({ rootDir: ROOT_DIR });
  const adminUsername = process.env.ADMIN_USERNAME || "admin";
  const adminPassword = process.env.ADMIN_PASSWORD || "Venugopal@Admin2026";

  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  app.use(express.json({ limit: "5mb" }));
  app.use(express.urlencoded({ extended: true, limit: "5mb" }));

  // Ensure DB tables are seeded once (handles both local boot & serverless cold starts)
  app.use((req, res, next) => {
    if (req.path.endsWith(".css") || req.path.endsWith(".js") || req.path.startsWith("/uploads/")) {
      return next();
    }
    store
      .ensureSeeded({ adminUsername, adminPassword })
      .then(() => next())
      .catch(next);
  });

  if (store.mode === "sqlite" && fs.existsSync(UPLOADS_DIR)) {
    app.use("/uploads", express.static(UPLOADS_DIR, { maxAge: "7d" }));
  }
  app.use(express.static(PUBLIC_DIR, { index: false }));

  app.use("/api", createPublicRouter(store, sessionSecret));
  app.use("/api", createAdminRouter(store, { sessionSecret }));

  app.get("/robots.txt", (req, res) => {
    const origin = `${req.protocol}://${req.get("host")}`;
    res.type("text/plain").send(
      `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/admin\nSitemap: ${origin}/sitemap.xml\n`
    );
  });

  app.get("/sitemap.xml", async (req, res, next) => {
    try {
      const origin = `${req.protocol}://${req.get("host")}`;
      const portfolio = await store.getPublishedPortfolio();
      const urls = [
        `${origin}/`,
        ...(portfolio.projects || []).map((p) => `${origin}/projects/${encodeURIComponent(p.slug)}`)
      ];
      const xml =
        `<?xml version="1.0" encoding="UTF-8"?>\n` +
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
        urls.map((u) => `  <url><loc>${escapeXml(u)}</loc></url>`).join("\n") +
        `\n</urlset>`;
      res.type("application/xml").send(xml);
    } catch (err) {
      next(err);
    }
  });

  app.get("/", async (req, res, next) => {
    try {
      const portfolio = await store.getPublishedPortfolio();
      const p = portfolio.profile || {};
      const origin = `${req.protocol}://${req.get("host")}`;
      sendHtmlWithMeta(res, path.join(TEMPLATES_DIR, "index.html"), {
        title: p.seo_title || `${p.name || "Portfolio"} — ${p.title || ""}`,
        description: p.seo_description || p.tagline || "",
        image: p.og_image_url || p.profile_image_url || "",
        url: `${origin}/`
      });
    } catch (err) {
      next(err);
    }
  });

  app.get("/projects/:slug", async (req, res, next) => {
    try {
      const portfolio = await store.getPublishedPortfolio();
      const project = (portfolio.projects || []).find((pr) => pr.slug === req.params.slug);
      const isPreview = req.query.preview === "1";
      const p = portfolio.profile || {};
      const origin = `${req.protocol}://${req.get("host")}`;

      if (!project && !isPreview) {
        return res.status(404).sendFile(path.join(PUBLIC_DIR, "404.html"));
      }

      sendHtmlWithMeta(res, path.join(TEMPLATES_DIR, "project.html"), {
        title: project
          ? `${project.title} — ${p.name || "Portfolio"}`
          : `Project Preview — ${p.name || "Portfolio"}`,
        description: project ? project.summary : p.seo_description || "",
        image: (project && project.thumbnail_url) || p.og_image_url || "",
        url: `${origin}/projects/${encodeURIComponent(req.params.slug)}`
      });
    } catch (err) {
      next(err);
    }
  });

  app.get("/admin", (_req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, "admin.html"));
  });

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

  app.use((_req, res) => {
    res.status(404).sendFile(path.join(PUBLIC_DIR, "404.html"));
  });

  app.use((err, req, res, _next) => {
    console.error("Unhandled server error:", err);
    if (req.path.startsWith("/api")) {
      return res.status(500).json({ error: err.message || "Internal server error." });
    }
    res.status(500).send("Internal server error.");
  });

  return { app, store };
}

module.exports = { createApp };
