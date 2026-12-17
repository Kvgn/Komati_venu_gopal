"use strict";

const { hashPassword } = require("./security");
const { publishPortfolio } = require("./db");
const { getInitialSeedData } = require("./seedData");

function seedDatabase(db, { adminUsername, adminPassword }) {
  const now = new Date().toISOString();
  const seed = getInitialSeedData();

  const existingAdmin = db.prepare("SELECT id FROM admin_users LIMIT 1").get();
  if (!existingAdmin) {
    db.prepare(
      "INSERT INTO admin_users (username, password_hash, updated_at) VALUES (?, ?, ?)"
    ).run(adminUsername, hashPassword(adminPassword), now);
  }

  const existingProfile = db.prepare("SELECT id FROM profile_settings WHERE id = 1").get();
  if (!existingProfile) {
    const p = seed.profile;
    db.prepare(`
      INSERT INTO profile_settings (
        id, name, title, tagline, bio, location, email, phone,
        availability_text, profile_image_url, resume_pdf_url,
        seo_title, seo_description, og_image_url,
        social_links_json, highlights_json, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      p.name, p.title, p.tagline, p.bio, p.location, p.email, p.phone,
      p.availability_text, p.profile_image_url, p.resume_pdf_url,
      p.seo_title, p.seo_description, p.og_image_url,
      JSON.stringify(p.social_links), JSON.stringify(p.highlights), now
    );
  }

  if (db.prepare("SELECT COUNT(*) AS count FROM sections_config").get().count === 0) {
    const stmt = db.prepare("INSERT INTO sections_config (section_key, label, visible, sort_order) VALUES (?, ?, ?, ?)");
    for (const s of seed.sections) stmt.run(s.section_key, s.label, s.visible, s.sort_order);
  }

  if (db.prepare("SELECT COUNT(*) AS count FROM projects").get().count === 0) {
    const stmt = db.prepare(`
      INSERT INTO projects (
        slug, title, category, summary, description, tech_stack_json, highlights_json,
        thumbnail_url, gallery_json, video_url, github_url, demo_url,
        badge, featured, status, sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, '', '[]', '', '', '', ?, ?, ?, ?, ?, ?)
    `);
    for (const p of seed.projects) {
      stmt.run(
        p.slug, p.title, p.category, p.summary, p.description,
        JSON.stringify(p.tech_stack), JSON.stringify(p.highlights),
        p.badge, p.featured, p.status, p.sort_order, now, now
      );
    }
  }

  if (db.prepare("SELECT COUNT(*) AS count FROM skills").get().count === 0) {
    const stmt = db.prepare("INSERT INTO skills (name, category, level, sort_order) VALUES (?, ?, ?, ?)");
    for (const s of seed.skills) stmt.run(s.name, s.category, s.level, s.sort_order);
  }

  if (db.prepare("SELECT COUNT(*) AS count FROM experiences").get().count === 0) {
    const stmt = db.prepare("INSERT INTO experiences (role, company, location, period, highlights_json, tags_json, status, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    for (const e of seed.experiences) {
      stmt.run(e.role, e.company, e.location, e.period, JSON.stringify(e.highlights), JSON.stringify(e.tags), e.status, e.sort_order);
    }
  }

  if (db.prepare("SELECT COUNT(*) AS count FROM education").get().count === 0) {
    const stmt = db.prepare("INSERT INTO education (degree, institution, location, period, score, description, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)");
    for (const e of seed.education) stmt.run(e.degree, e.institution, e.location, e.period, e.score, e.description, e.sort_order);
  }

  if (db.prepare("SELECT COUNT(*) AS count FROM certifications").get().count === 0) {
    const stmt = db.prepare("INSERT INTO certifications (title, issuer, date_label, credential_url, sort_order) VALUES (?, ?, ?, ?, ?)");
    for (const c of seed.certifications) stmt.run(c.title, c.issuer, c.date_label, c.credential_url, c.sort_order);
  }

  if (db.prepare("SELECT COUNT(*) AS count FROM achievements").get().count === 0) {
    const stmt = db.prepare("INSERT INTO achievements (title, organization, year, description, sort_order) VALUES (?, ?, ?, ?, ?)");
    for (const a of seed.achievements) stmt.run(a.title, a.organization, a.year, a.description, a.sort_order);
  }

  if (db.prepare("SELECT COUNT(*) AS count FROM services").get().count === 0) {
    const stmt = db.prepare("INSERT INTO services (title, description, icon, tags_json, status, sort_order) VALUES (?, ?, ?, ?, ?, ?)");
    for (const s of seed.services) stmt.run(s.title, s.description, s.icon, JSON.stringify(s.tags), s.status, s.sort_order);
  }

  if (!db.prepare("SELECT id FROM portfolio_snapshots WHERE id = 1").get()) {
    publishPortfolio(db);
  }
}

module.exports = { seedDatabase };
