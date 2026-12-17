"use strict";

const express = require("express");
const { sendContactNotification } = require("../mailer");
const { COOKIE_NAME, parseCookies, verifySessionToken, sanitizeText } = require("../security");

function createPublicRouter(store, sessionSecret) {
  const router = express.Router();

  function isAdminPreview(req) {
    if (req.query.preview !== "1") return false;
    const cookies = parseCookies(req.headers.cookie);
    const session = verifySessionToken(cookies[COOKIE_NAME], sessionSecret);
    return Boolean(session && session.username);
  }

  router.get("/portfolio", async (req, res) => {
    try {
      const preview = isAdminPreview(req);
      const data = preview
        ? await store.getDraftPortfolio()
        : await store.getPublishedPortfolio();
      res.json({ ...data, preview });
    } catch (err) {
      console.error("Error loading portfolio:", err);
      res.status(500).json({ error: "Failed to load portfolio data." });
    }
  });

  router.get("/projects/:slug", async (req, res) => {
    try {
      const slug = sanitizeText(req.params.slug, 100);
      const preview = isAdminPreview(req);
      const portfolio = preview
        ? await store.getDraftPortfolio()
        : await store.getPublishedPortfolio();
      const project = (portfolio.projects || []).find((p) => p.slug === slug);
      if (!project) {
        return res.status(404).json({ error: "Project not found." });
      }
      res.json({ project, profile: portfolio.profile, preview });
    } catch (err) {
      console.error("Error loading project:", err);
      res.status(500).json({ error: "Failed to load project." });
    }
  });

  router.post("/visits", async (req, res) => {
    try {
      const reqPath = sanitizeText(req.body?.path || "/", 200);
      if (reqPath.startsWith("/admin") || reqPath.startsWith("/api")) {
        return res.status(204).end();
      }
      const projectSlug = sanitizeText(req.body?.project_slug || "", 100);
      const referrer = sanitizeText(req.body?.referrer || "", 300);
      await store.recordVisit({ path: reqPath, project_slug: projectSlug, referrer });
      res.status(201).json({ ok: true });
    } catch (err) {
      console.error("Visit tracking error:", err);
      res.status(200).json({ ok: false });
    }
  });

  router.post("/contact", async (req, res) => {
    try {
      if (req.body?.website) {
        return res.status(200).json({ ok: true, message: "Thank you for your message." });
      }

      const name = sanitizeText(req.body?.name, 120);
      const email = sanitizeText(req.body?.email, 160);
      const subject = sanitizeText(req.body?.subject, 200);
      const message = sanitizeText(req.body?.message, 4000);

      if (!name || name.length < 2) {
        return res.status(400).json({ error: "Please provide your name (at least 2 characters)." });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: "Please enter a valid email address." });
      }
      if (!message || message.length < 10) {
        return res.status(400).json({ error: "Please write a message of at least 10 characters." });
      }

      const msgId = await store.createContactMessage({
        name,
        email,
        subject: subject || "Portfolio Inquiry",
        message
      });

      let emailStatus = "not_configured";
      try {
        const result = await sendContactNotification(store, { name, email, subject, message });
        emailStatus = result.status;
      } catch (mailErr) {
        console.error("Email forwarding error:", mailErr);
        emailStatus = "failed";
      }

      await store.updateContactMessageEmailStatus(msgId, emailStatus);

      res.status(201).json({
        ok: true,
        email_sent: emailStatus === "sent",
        message: "Your message has been sent successfully. I will get back to you soon."
      });
    } catch (err) {
      console.error("Contact submission error:", err);
      res.status(500).json({ error: "Unable to send your message right now. Please try again." });
    }
  });

  return router;
}

module.exports = { createPublicRouter };
