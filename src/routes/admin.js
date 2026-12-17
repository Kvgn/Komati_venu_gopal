"use strict";

const crypto = require("node:crypto");
const express = require("express");
const multer = require("multer");

const { getSmtpConfig, sendContactNotification } = require("../mailer");
const {
  COOKIE_NAME,
  SESSION_TTL_MS,
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
  parseCookies,
  isSafeUrl,
  sanitizeText,
  slugify
} = require("../security");

const ALLOWED_UPLOADS = {
  "image/png": { ext: ".png", kind: "image" },
  "image/jpeg": { ext: ".jpg", kind: "image" },
  "image/webp": { ext: ".webp", kind: "image" },
  "image/gif": { ext: ".gif", kind: "image" },
  "video/mp4": { ext: ".mp4", kind: "video" },
  "video/webm": { ext: ".webm", kind: "video" },
  "application/pdf": { ext: ".pdf", kind: "document" }
};

function createAdminRouter(store, { sessionSecret }) {
  const router = express.Router();
  const loginAttempts = new Map();

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 50 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (!ALLOWED_UPLOADS[file.mimetype]) {
        return cb(
          new Error("Unsupported file type. Allowed: PNG, JPG, WEBP, GIF, MP4, WEBM, PDF.")
        );
      }
      cb(null, true);
    }
  });

  function getSession(req) {
    const cookies = parseCookies(req.headers.cookie);
    return verifySessionToken(cookies[COOKIE_NAME], sessionSecret);
  }

  function requireAdmin(req, res, next) {
    const session = getSession(req);
    if (!session) {
      return res.status(401).json({ error: "Authentication required." });
    }
    req.adminUser = session;
    next();
  }

  function asyncHandler(fn) {
    return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  }

  function normalizeStringList(input, maxItemLen = 300) {
    if (Array.isArray(input)) {
      return input.map((v) => sanitizeText(v, maxItemLen)).filter(Boolean);
    }
    if (typeof input === "string") {
      return input
        .split(/\r?\n|,/)
        .map((v) => sanitizeText(v, maxItemLen))
        .filter(Boolean);
    }
    return [];
  }

  function normalizeBullets(input) {
    if (Array.isArray(input)) {
      return input.map((v) => sanitizeText(v, 500)).filter(Boolean);
    }
    if (typeof input === "string") {
      return input
        .split(/\r?\n/)
        .map((v) => sanitizeText(v, 500))
        .filter(Boolean);
    }
    return [];
  }

  // --- Auth endpoints ---
  router.get("/auth/me", (req, res) => {
    const session = getSession(req);
    if (!session) {
      return res.json({ authenticated: false });
    }
    res.json({ authenticated: true, username: session.username });
  });

  router.post(
    "/auth/login",
    asyncHandler(async (req, res) => {
      const ip = req.ip || "local";
      const now = Date.now();
      const record = loginAttempts.get(ip) || { count: 0, resetAt: now + 5 * 60 * 1000 };
      if (now > record.resetAt) {
        record.count = 0;
        record.resetAt = now + 5 * 60 * 1000;
      }
      if (record.count >= 10) {
        return res.status(429).json({
          error: "Too many failed login attempts. Please wait 5 minutes and try again."
        });
      }

      const username = sanitizeText(req.body?.username, 80);
      const password = String(req.body?.password || "");
      const user = await store.getAdminByUsername(username);

      if (!user || !verifyPassword(password, user.password_hash)) {
        record.count += 1;
        loginAttempts.set(ip, record);
        return res.status(401).json({ error: "Invalid username or password." });
      }

      loginAttempts.delete(ip);
      const token = signSessionToken({ userId: user.id, username: user.username }, sessionSecret);
      res.cookie(COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: SESSION_TTL_MS
      });
      res.json({ ok: true, username: user.username });
    })
  );

  router.post("/auth/logout", (_req, res) => {
    res.clearCookie(COOKIE_NAME, { path: "/" });
    res.json({ ok: true });
  });

  router.post(
    "/auth/change-password",
    requireAdmin,
    asyncHandler(async (req, res) => {
      const currentPassword = String(req.body?.currentPassword || "");
      const newPassword = String(req.body?.newPassword || "");
      if (newPassword.length < 8) {
        return res.status(400).json({ error: "New password must be at least 8 characters." });
      }
      const user = await store.getAdminById(req.adminUser.userId);
      if (!user || !verifyPassword(currentPassword, user.password_hash)) {
        return res.status(400).json({ error: "Current password is incorrect." });
      }
      await store.updateAdminPassword(user.id, hashPassword(newPassword));
      res.json({ ok: true, message: "Password updated successfully." });
    })
  );

  // All routes below require authenticated admin
  router.use("/admin", requireAdmin);

  // --- Overview & Analytics ---
  router.get(
    "/admin/overview",
    asyncHandler(async (_req, res) => {
      const overview = await store.getOverview();
      res.json(overview);
    })
  );

  // --- Full Draft State + Publish / Discard ---
  router.get(
    "/admin/portfolio",
    asyncHandler(async (_req, res) => {
      const data = await store.getDraftPortfolio();
      res.json(data);
    })
  );

  router.post(
    "/admin/publish",
    asyncHandler(async (_req, res) => {
      const published = await store.publishPortfolio();
      res.json({ ok: true, message: "Portfolio published live!", portfolio: published });
    })
  );

  router.post(
    "/admin/discard-draft",
    asyncHandler(async (_req, res) => {
      await store.discardDraft();
      res.json({ ok: true, message: "Draft changes discarded and reverted to published state." });
    })
  );

  // --- Profile & SEO ---
  router.put(
    "/admin/profile",
    asyncHandler(async (req, res) => {
      const b = req.body || {};
      const name = sanitizeText(b.name, 120);
      const title = sanitizeText(b.title, 160);
      const email = sanitizeText(b.email, 160);

      if (!name || !title) {
        return res.status(400).json({ error: "Name and professional title are required." });
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: "Please enter a valid email address." });
      }

      const profile_image_url = sanitizeText(b.profile_image_url, 500);
      const resume_pdf_url = sanitizeText(b.resume_pdf_url, 500);
      const og_image_url = sanitizeText(b.og_image_url, 500);

      if (!isSafeUrl(profile_image_url) || !isSafeUrl(resume_pdf_url) || !isSafeUrl(og_image_url)) {
        return res.status(400).json({ error: "Media URLs must start with http(s):// or /uploads/." });
      }

      const social_links = Array.isArray(b.social_links)
        ? b.social_links
            .map((item) => ({
              platform: sanitizeText(item?.platform, 60),
              url: sanitizeText(item?.url, 400)
            }))
            .filter((item) => item.platform && isSafeUrl(item.url))
        : [];

      const highlights = Array.isArray(b.highlights)
        ? b.highlights
            .map((item) => ({
              label: sanitizeText(item?.label, 60),
              value: sanitizeText(item?.value, 120)
            }))
            .filter((item) => item.label && item.value)
        : [];

      const published = await store.updateProfile(
        {
          name,
          title,
          tagline: sanitizeText(b.tagline, 500),
          bio: sanitizeText(b.bio, 4000),
          location: sanitizeText(b.location, 160),
          email,
          phone: sanitizeText(b.phone, 60),
          availability_text: sanitizeText(b.availability_text, 120),
          profile_image_url,
          resume_pdf_url,
          seo_title: sanitizeText(b.seo_title, 160),
          seo_description: sanitizeText(b.seo_description, 400),
          og_image_url,
          social_links,
          highlights
        },
        { publishNow: b.publishNow === true }
      );

      res.json({ ok: true, published });
    })
  );

  // --- Sections Reorder & Visibility ---
  router.put(
    "/admin/sections",
    asyncHandler(async (req, res) => {
      const list = Array.isArray(req.body?.sections) ? req.body.sections : null;
      if (!list) {
        return res.status(400).json({ error: "Expected sections array." });
      }
      const sections = list.map((sec) => ({
        section_key: sanitizeText(sec.section_key, 40),
        label: sanitizeText(sec.label, 80) || sec.section_key,
        visible: Boolean(sec.visible)
      }));
      const published = await store.updateSections(sections, { publishNow: req.body?.publishNow === true });
      res.json({ ok: true, published });
    })
  );

  // --- Projects CRUD + Reorder ---
  router.put(
    "/admin/projects/reorder",
    asyncHandler(async (req, res) => {
      const published = await store.reorderProjects(req.body?.ids, { publishNow: req.body?.publishNow === true });
      res.json({ ok: true, published });
    })
  );

  router.post(
    "/admin/projects",
    asyncHandler(async (req, res) => {
      const b = req.body || {};
      const title = sanitizeText(b.title, 160);
      const summary = sanitizeText(b.summary, 600);
      if (!title || !summary) {
        return res.status(400).json({ error: "Project title and summary are required." });
      }

      let slug = slugify(b.slug || title) || `project-${Date.now()}`;
      if (await store.findProjectBySlug(slug)) {
        slug = `${slug}-${Date.now().toString().slice(-4)}`;
      }

      const thumbnail_url = sanitizeText(b.thumbnail_url, 500);
      const video_url = sanitizeText(b.video_url, 500);
      const github_url = sanitizeText(b.github_url, 500);
      const demo_url = sanitizeText(b.demo_url, 500);
      const gallery = normalizeStringList(b.gallery, 500).filter((u) => isSafeUrl(u, { allowEmpty: false }));

      if (![thumbnail_url, video_url, github_url, demo_url].every((u) => isSafeUrl(u))) {
        return res.status(400).json({ error: "Project URLs must use http(s):// or /uploads/." });
      }

      const result = await store.createProject(
        {
          slug,
          title,
          category: sanitizeText(b.category, 80) || "Machine Learning",
          summary,
          description: sanitizeText(b.description, 5000) || summary,
          tech_stack: normalizeStringList(b.tech_stack, 80),
          highlights: normalizeBullets(b.highlights),
          thumbnail_url,
          gallery,
          video_url,
          github_url,
          demo_url,
          badge: sanitizeText(b.badge, 80),
          featured: Boolean(b.featured),
          status: b.status === "draft" ? "draft" : "published"
        },
        { publishNow: b.publishNow === true }
      );
      res.status(201).json({ ok: true, ...result });
    })
  );

  router.put(
    "/admin/projects/:id",
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const b = req.body || {};
      const title = sanitizeText(b.title, 160);
      const summary = sanitizeText(b.summary, 600);
      if (!title || !summary) {
        return res.status(400).json({ error: "Project title and summary are required." });
      }

      const slug = slugify(b.slug || title) || `project-${id}`;
      if (await store.findProjectBySlug(slug, id)) {
        return res.status(400).json({ error: "Another project already uses that slug." });
      }

      const thumbnail_url = sanitizeText(b.thumbnail_url, 500);
      const video_url = sanitizeText(b.video_url, 500);
      const github_url = sanitizeText(b.github_url, 500);
      const demo_url = sanitizeText(b.demo_url, 500);
      const gallery = normalizeStringList(b.gallery, 500).filter((u) => isSafeUrl(u, { allowEmpty: false }));

      if (![thumbnail_url, video_url, github_url, demo_url].every((u) => isSafeUrl(u))) {
        return res.status(400).json({ error: "Project URLs must use http(s):// or /uploads/." });
      }

      const published = await store.updateProject(
        id,
        {
          slug,
          title,
          category: sanitizeText(b.category, 80) || "Machine Learning",
          summary,
          description: sanitizeText(b.description, 5000) || summary,
          tech_stack: normalizeStringList(b.tech_stack, 80),
          highlights: normalizeBullets(b.highlights),
          thumbnail_url,
          gallery,
          video_url,
          github_url,
          demo_url,
          badge: sanitizeText(b.badge, 80),
          featured: Boolean(b.featured),
          status: b.status === "draft" ? "draft" : "published"
        },
        { publishNow: b.publishNow === true }
      );
      res.json({ ok: true, published });
    })
  );

  router.delete(
    "/admin/projects/:id",
    asyncHandler(async (req, res) => {
      const published = await store.deleteProject(Number(req.params.id), { publishNow: false });
      res.json({ ok: true, published });
    })
  );

  // --- Skills CRUD + Reorder ---
  router.put(
    "/admin/skills/reorder",
    asyncHandler(async (req, res) => {
      const published = await store.reorderSkills(req.body?.ids, { publishNow: false });
      res.json({ ok: true, published });
    })
  );

  router.post(
    "/admin/skills",
    asyncHandler(async (req, res) => {
      const name = sanitizeText(req.body?.name, 80);
      const category = sanitizeText(req.body?.category, 80) || "General";
      const level = Math.max(0, Math.min(100, Number(req.body?.level ?? 80) || 80));
      if (!name) return res.status(400).json({ error: "Skill name is required." });
      const result = await store.createSkill({ name, category, level }, { publishNow: req.body?.publishNow === true });
      res.status(201).json({ ok: true, ...result });
    })
  );

  router.put(
    "/admin/skills/:id",
    asyncHandler(async (req, res) => {
      const name = sanitizeText(req.body?.name, 80);
      const category = sanitizeText(req.body?.category, 80) || "General";
      const level = Math.max(0, Math.min(100, Number(req.body?.level ?? 80) || 80));
      if (!name) return res.status(400).json({ error: "Skill name is required." });
      const published = await store.updateSkill(
        Number(req.params.id),
        { name, category, level },
        { publishNow: req.body?.publishNow === true }
      );
      res.json({ ok: true, published });
    })
  );

  router.delete(
    "/admin/skills/:id",
    asyncHandler(async (req, res) => {
      const published = await store.deleteSkill(Number(req.params.id), { publishNow: false });
      res.json({ ok: true, published });
    })
  );

  // --- Experiences CRUD + Reorder ---
  router.put(
    "/admin/experiences/reorder",
    asyncHandler(async (req, res) => {
      const published = await store.reorderExperiences(req.body?.ids, { publishNow: false });
      res.json({ ok: true, published });
    })
  );

  router.post(
    "/admin/experiences",
    asyncHandler(async (req, res) => {
      const b = req.body || {};
      const role = sanitizeText(b.role, 140);
      const company = sanitizeText(b.company, 140);
      const period = sanitizeText(b.period, 80);
      if (!role || !company || !period) {
        return res.status(400).json({ error: "Role, company, and period are required." });
      }
      const result = await store.createExperience(
        {
          role,
          company,
          location: sanitizeText(b.location, 100),
          period,
          highlights: normalizeBullets(b.highlights),
          tags: normalizeStringList(b.tags, 60),
          status: b.status === "draft" ? "draft" : "published"
        },
        { publishNow: b.publishNow === true }
      );
      res.status(201).json({ ok: true, ...result });
    })
  );

  router.put(
    "/admin/experiences/:id",
    asyncHandler(async (req, res) => {
      const b = req.body || {};
      const role = sanitizeText(b.role, 140);
      const company = sanitizeText(b.company, 140);
      const period = sanitizeText(b.period, 80);
      if (!role || !company || !period) {
        return res.status(400).json({ error: "Role, company, and period are required." });
      }
      const published = await store.updateExperience(
        Number(req.params.id),
        {
          role,
          company,
          location: sanitizeText(b.location, 100),
          period,
          highlights: normalizeBullets(b.highlights),
          tags: normalizeStringList(b.tags, 60),
          status: b.status === "draft" ? "draft" : "published"
        },
        { publishNow: b.publishNow === true }
      );
      res.json({ ok: true, published });
    })
  );

  router.delete(
    "/admin/experiences/:id",
    asyncHandler(async (req, res) => {
      const published = await store.deleteExperience(Number(req.params.id), { publishNow: false });
      res.json({ ok: true, published });
    })
  );

  // --- Education CRUD + Reorder ---
  router.put(
    "/admin/education/reorder",
    asyncHandler(async (req, res) => {
      const published = await store.reorderEducation(req.body?.ids, { publishNow: false });
      res.json({ ok: true, published });
    })
  );

  router.post(
    "/admin/education",
    asyncHandler(async (req, res) => {
      const b = req.body || {};
      const degree = sanitizeText(b.degree, 160);
      const institution = sanitizeText(b.institution, 160);
      const period = sanitizeText(b.period, 80);
      if (!degree || !institution || !period) {
        return res.status(400).json({ error: "Degree, institution, and period are required." });
      }
      const result = await store.createEducation(
        {
          degree,
          institution,
          location: sanitizeText(b.location, 120),
          period,
          score: sanitizeText(b.score, 80),
          description: sanitizeText(b.description, 1000)
        },
        { publishNow: b.publishNow === true }
      );
      res.status(201).json({ ok: true, ...result });
    })
  );

  router.put(
    "/admin/education/:id",
    asyncHandler(async (req, res) => {
      const b = req.body || {};
      const degree = sanitizeText(b.degree, 160);
      const institution = sanitizeText(b.institution, 160);
      const period = sanitizeText(b.period, 80);
      if (!degree || !institution || !period) {
        return res.status(400).json({ error: "Degree, institution, and period are required." });
      }
      const published = await store.updateEducation(
        Number(req.params.id),
        {
          degree,
          institution,
          location: sanitizeText(b.location, 120),
          period,
          score: sanitizeText(b.score, 80),
          description: sanitizeText(b.description, 1000)
        },
        { publishNow: b.publishNow === true }
      );
      res.json({ ok: true, published });
    })
  );

  router.delete(
    "/admin/education/:id",
    asyncHandler(async (req, res) => {
      const published = await store.deleteEducation(Number(req.params.id), { publishNow: false });
      res.json({ ok: true, published });
    })
  );

  // --- Certifications CRUD + Reorder ---
  router.put(
    "/admin/certifications/reorder",
    asyncHandler(async (req, res) => {
      const published = await store.reorderCertifications(req.body?.ids, { publishNow: false });
      res.json({ ok: true, published });
    })
  );

  router.post(
    "/admin/certifications",
    asyncHandler(async (req, res) => {
      const b = req.body || {};
      const title = sanitizeText(b.title, 160);
      const issuer = sanitizeText(b.issuer, 140);
      const credential_url = sanitizeText(b.credential_url, 500);
      if (!title || !issuer) return res.status(400).json({ error: "Title and issuer are required." });
      if (!isSafeUrl(credential_url)) return res.status(400).json({ error: "Invalid credential URL." });
      const result = await store.createCertification(
        { title, issuer, date_label: sanitizeText(b.date_label, 80), credential_url },
        { publishNow: b.publishNow === true }
      );
      res.status(201).json({ ok: true, ...result });
    })
  );

  router.put(
    "/admin/certifications/:id",
    asyncHandler(async (req, res) => {
      const b = req.body || {};
      const title = sanitizeText(b.title, 160);
      const issuer = sanitizeText(b.issuer, 140);
      const credential_url = sanitizeText(b.credential_url, 500);
      if (!title || !issuer) return res.status(400).json({ error: "Title and issuer are required." });
      if (!isSafeUrl(credential_url)) return res.status(400).json({ error: "Invalid credential URL." });
      const published = await store.updateCertification(
        Number(req.params.id),
        { title, issuer, date_label: sanitizeText(b.date_label, 80), credential_url },
        { publishNow: b.publishNow === true }
      );
      res.json({ ok: true, published });
    })
  );

  router.delete(
    "/admin/certifications/:id",
    asyncHandler(async (req, res) => {
      const published = await store.deleteCertification(Number(req.params.id), { publishNow: false });
      res.json({ ok: true, published });
    })
  );

  // --- Achievements CRUD + Reorder ---
  router.put(
    "/admin/achievements/reorder",
    asyncHandler(async (req, res) => {
      const published = await store.reorderAchievements(req.body?.ids, { publishNow: false });
      res.json({ ok: true, published });
    })
  );

  router.post(
    "/admin/achievements",
    asyncHandler(async (req, res) => {
      const b = req.body || {};
      const title = sanitizeText(b.title, 180);
      if (!title) return res.status(400).json({ error: "Achievement title is required." });
      const result = await store.createAchievement(
        {
          title,
          organization: sanitizeText(b.organization, 140),
          year: sanitizeText(b.year, 40),
          description: sanitizeText(b.description, 1000)
        },
        { publishNow: b.publishNow === true }
      );
      res.status(201).json({ ok: true, ...result });
    })
  );

  router.put(
    "/admin/achievements/:id",
    asyncHandler(async (req, res) => {
      const b = req.body || {};
      const title = sanitizeText(b.title, 180);
      if (!title) return res.status(400).json({ error: "Achievement title is required." });
      const published = await store.updateAchievement(
        Number(req.params.id),
        {
          title,
          organization: sanitizeText(b.organization, 140),
          year: sanitizeText(b.year, 40),
          description: sanitizeText(b.description, 1000)
        },
        { publishNow: b.publishNow === true }
      );
      res.json({ ok: true, published });
    })
  );

  router.delete(
    "/admin/achievements/:id",
    asyncHandler(async (req, res) => {
      const published = await store.deleteAchievement(Number(req.params.id), { publishNow: false });
      res.json({ ok: true, published });
    })
  );

  // --- Services CRUD + Reorder ---
  router.put(
    "/admin/services/reorder",
    asyncHandler(async (req, res) => {
      const published = await store.reorderServices(req.body?.ids, { publishNow: false });
      res.json({ ok: true, published });
    })
  );

  router.post(
    "/admin/services",
    asyncHandler(async (req, res) => {
      const b = req.body || {};
      const title = sanitizeText(b.title, 140);
      const description = sanitizeText(b.description, 1000);
      if (!title || !description) {
        return res.status(400).json({ error: "Service title and description are required." });
      }
      const result = await store.createService(
        {
          title,
          description,
          icon: sanitizeText(b.icon, 40) || "cpu",
          tags: normalizeStringList(b.tags, 60),
          status: b.status === "draft" ? "draft" : "published"
        },
        { publishNow: b.publishNow === true }
      );
      res.status(201).json({ ok: true, ...result });
    })
  );

  router.put(
    "/admin/services/:id",
    asyncHandler(async (req, res) => {
      const b = req.body || {};
      const title = sanitizeText(b.title, 140);
      const description = sanitizeText(b.description, 1000);
      if (!title || !description) {
        return res.status(400).json({ error: "Service title and description are required." });
      }
      const published = await store.updateService(
        Number(req.params.id),
        {
          title,
          description,
          icon: sanitizeText(b.icon, 40) || "cpu",
          tags: normalizeStringList(b.tags, 60),
          status: b.status === "draft" ? "draft" : "published"
        },
        { publishNow: b.publishNow === true }
      );
      res.json({ ok: true, published });
    })
  );

  router.delete(
    "/admin/services/:id",
    asyncHandler(async (req, res) => {
      const published = await store.deleteService(Number(req.params.id), { publishNow: false });
      res.json({ ok: true, published });
    })
  );

  // --- Testimonials CRUD + Reorder ---
  router.put(
    "/admin/testimonials/reorder",
    asyncHandler(async (req, res) => {
      const published = await store.reorderTestimonials(req.body?.ids, { publishNow: false });
      res.json({ ok: true, published });
    })
  );

  router.post(
    "/admin/testimonials",
    asyncHandler(async (req, res) => {
      const b = req.body || {};
      const author_name = sanitizeText(b.author_name, 120);
      const quote = sanitizeText(b.quote, 1500);
      const avatar_url = sanitizeText(b.avatar_url, 500);
      if (!author_name || !quote) {
        return res.status(400).json({ error: "Author name and testimonial quote are required." });
      }
      if (!isSafeUrl(avatar_url)) return res.status(400).json({ error: "Invalid avatar URL." });
      const result = await store.createTestimonial(
        {
          author_name,
          author_role: sanitizeText(b.author_role, 120),
          company: sanitizeText(b.company, 120),
          quote,
          avatar_url,
          rating: Math.max(1, Math.min(5, Number(b.rating ?? 5) || 5)),
          status: b.status === "draft" ? "draft" : "published"
        },
        { publishNow: b.publishNow === true }
      );
      res.status(201).json({ ok: true, ...result });
    })
  );

  router.put(
    "/admin/testimonials/:id",
    asyncHandler(async (req, res) => {
      const b = req.body || {};
      const author_name = sanitizeText(b.author_name, 120);
      const quote = sanitizeText(b.quote, 1500);
      const avatar_url = sanitizeText(b.avatar_url, 500);
      if (!author_name || !quote) {
        return res.status(400).json({ error: "Author name and testimonial quote are required." });
      }
      if (!isSafeUrl(avatar_url)) return res.status(400).json({ error: "Invalid avatar URL." });
      const published = await store.updateTestimonial(
        Number(req.params.id),
        {
          author_name,
          author_role: sanitizeText(b.author_role, 120),
          company: sanitizeText(b.company, 120),
          quote,
          avatar_url,
          rating: Math.max(1, Math.min(5, Number(b.rating ?? 5) || 5)),
          status: b.status === "draft" ? "draft" : "published"
        },
        { publishNow: b.publishNow === true }
      );
      res.json({ ok: true, published });
    })
  );

  router.delete(
    "/admin/testimonials/:id",
    asyncHandler(async (req, res) => {
      const published = await store.deleteTestimonial(Number(req.params.id), { publishNow: false });
      res.json({ ok: true, published });
    })
  );

  // --- Media Uploads (local or Supabase Storage + signed direct upload for large videos) ---
  router.get(
    "/admin/media",
    asyncHandler(async (_req, res) => {
      const items = await store.listMedia();
      res.json({ items });
    })
  );

  router.post(
    "/admin/upload-url",
    asyncHandler(async (req, res) => {
      const mimeType = sanitizeText(req.body?.mimeType, 100);
      const originalName = sanitizeText(req.body?.originalName, 200) || "upload";
      const sizeBytes = Number(req.body?.sizeBytes || 0);
      const spec = ALLOWED_UPLOADS[mimeType];

      if (!spec) {
        return res.status(400).json({
          error: "Unsupported file type. Allowed: PNG, JPG, WEBP, GIF, MP4, WEBM, PDF."
        });
      }
      if (sizeBytes > 50 * 1024 * 1024) {
        return res.status(400).json({ error: "File size exceeds 50 MB limit." });
      }

      const filename = `${crypto.randomUUID()}${spec.ext}`;
      const info = await store.createSignedUpload({
        originalName,
        filename,
        mimeType,
        sizeBytes,
        kind: spec.kind
      });
      res.json({ ...info, filename, kind: spec.kind });
    })
  );

  router.post(
    "/admin/upload-complete",
    asyncHandler(async (req, res) => {
      const mimeType = sanitizeText(req.body?.mimeType, 100);
      const spec = ALLOWED_UPLOADS[mimeType];
      const url = sanitizeText(req.body?.url, 500);
      if (!spec || !isSafeUrl(url, { allowEmpty: false })) {
        return res.status(400).json({ error: "Invalid uploaded file metadata." });
      }
      const media = await store.registerCompletedUpload({
        originalName: sanitizeText(req.body?.originalName, 200) || "upload",
        filename: sanitizeText(req.body?.filename, 200),
        mimeType,
        sizeBytes: Number(req.body?.sizeBytes || 0),
        url,
        kind: spec.kind
      });
      res.status(201).json({ ok: true, url: media.url, media });
    })
  );

  router.post("/admin/upload", (req, res, next) => {
    upload.single("file")(req, res, async (err) => {
      if (err) {
        return res.status(400).json({ error: err.message || "File upload failed." });
      }
      if (!req.file) {
        return res.status(400).json({ error: "No file uploaded." });
      }
      try {
        const spec = ALLOWED_UPLOADS[req.file.mimetype];
        const filename = `${crypto.randomUUID()}${spec.ext}`;
        const media = await store.saveUploadedBuffer({
          buffer: req.file.buffer,
          originalName: sanitizeText(req.file.originalname, 200),
          filename,
          mimeType: req.file.mimetype,
          sizeBytes: req.file.size,
          kind: spec.kind
        });
        res.status(201).json({ ok: true, url: media.url, media });
      } catch (uploadErr) {
        next(uploadErr);
      }
    });
  });

  router.delete(
    "/admin/media/:id",
    asyncHandler(async (req, res) => {
      const ok = await store.deleteMediaById(Number(req.params.id));
      if (!ok) return res.status(404).json({ error: "Media file not found." });
      res.json({ ok: true });
    })
  );

  // --- Contact Messages ---
  router.get(
    "/admin/messages",
    asyncHandler(async (_req, res) => {
      const [messages, cfg] = await Promise.all([
        store.listContactMessages(),
        getSmtpConfig(store)
      ]);
      res.json({
        messages,
        email_forwarding: {
          configured: cfg.configured,
          notify_email: cfg.notifyEmail
        }
      });
    })
  );

  router.patch(
    "/admin/messages/:id",
    asyncHandler(async (req, res) => {
      await store.setContactMessageRead(Number(req.params.id), Boolean(req.body?.is_read));
      res.json({ ok: true });
    })
  );

  router.delete(
    "/admin/messages/:id",
    asyncHandler(async (req, res) => {
      await store.deleteContactMessage(Number(req.params.id));
      res.json({ ok: true });
    })
  );

  // --- Email Forwarding (SMTP) Settings ---
  router.get(
    "/admin/smtp",
    asyncHandler(async (_req, res) => {
      const cfg = await getSmtpConfig(store);
      res.json({
        configured: cfg.configured,
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        user: cfg.user,
        has_pass: cfg.hasPass,
        notify_email: cfg.notifyEmail
      });
    })
  );

  router.put(
    "/admin/smtp",
    asyncHandler(async (req, res) => {
      const b = req.body || {};
      const host = sanitizeText(b.host, 160) || "smtp.gmail.com";
      const port = Math.max(1, Math.min(65535, Number(b.port || 465)));
      const secure = b.secure !== false;
      const user = sanitizeText(b.user, 160);
      const notify_email = sanitizeText(b.notify_email, 160);

      if (!user) {
        return res.status(400).json({ error: "SMTP email / username is required." });
      }
      if (notify_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(notify_email)) {
        return res.status(400).json({ error: "Please enter a valid recipient email address." });
      }

      await store.saveSmtpSettings({
        host,
        port,
        secure,
        user,
        pass: b.pass,
        notify_email
      });
      res.json({ ok: true, message: "Email forwarding settings saved." });
    })
  );

  router.post(
    "/admin/smtp/test",
    asyncHandler(async (_req, res) => {
      const cfg = await getSmtpConfig(store);
      if (!cfg.configured) {
        return res.status(400).json({
          error: "SMTP is not configured yet. Enter your Gmail address and App Password first."
        });
      }
      try {
        await sendContactNotification(store, {
          name: "Portfolio CMS Test",
          email: cfg.notifyEmail,
          subject: "Test Email Notification",
          message: `Your portfolio contact form email forwarding to ${cfg.notifyEmail} is working!`
        });
        res.json({ ok: true, message: `Test email sent to ${cfg.notifyEmail}!` });
      } catch (err) {
        res.status(400).json({ error: `SMTP failed: ${err.message}` });
      }
    })
  );

  // --- Backup & Restore ---
  router.get(
    "/admin/backup",
    asyncHandler(async (_req, res) => {
      const backup = await store.exportBackup();
      const stamp = new Date().toISOString().slice(0, 10);
      res.setHeader("Content-Disposition", `attachment; filename="portfolio-backup-${stamp}.json"`);
      res.json(backup);
    })
  );

  router.post(
    "/admin/restore",
    asyncHandler(async (req, res) => {
      const backup = req.body?.portfolio || req.body;
      if (!backup || typeof backup !== "object" || !backup.profile || !Array.isArray(backup.sections)) {
        return res.status(400).json({ error: "Invalid backup JSON format." });
      }
      await store.restoreBackup(backup, { publishNow: req.body?.publishNow === true });
      res.json({ ok: true, message: "Backup restored successfully." });
    })
  );

  return router;
}

module.exports = { createAdminRouter };
