"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

function initDatabase(dbPath) {
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS profile_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      name TEXT NOT NULL,
      title TEXT NOT NULL,
      tagline TEXT NOT NULL,
      bio TEXT NOT NULL,
      location TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      availability_text TEXT NOT NULL DEFAULT '',
      profile_image_url TEXT NOT NULL DEFAULT '',
      resume_pdf_url TEXT NOT NULL DEFAULT '',
      seo_title TEXT NOT NULL DEFAULT '',
      seo_description TEXT NOT NULL DEFAULT '',
      og_image_url TEXT NOT NULL DEFAULT '',
      social_links_json TEXT NOT NULL DEFAULT '[]',
      highlights_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sections_config (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      section_key TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      visible INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      summary TEXT NOT NULL,
      description TEXT NOT NULL,
      tech_stack_json TEXT NOT NULL DEFAULT '[]',
      highlights_json TEXT NOT NULL DEFAULT '[]',
      thumbnail_url TEXT NOT NULL DEFAULT '',
      gallery_json TEXT NOT NULL DEFAULT '[]',
      video_url TEXT NOT NULL DEFAULT '',
      github_url TEXT NOT NULL DEFAULT '',
      demo_url TEXT NOT NULL DEFAULT '',
      badge TEXT NOT NULL DEFAULT '',
      featured INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'draft')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS skills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      level INTEGER NOT NULL DEFAULT 80,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS experiences (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role TEXT NOT NULL,
      company TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT '',
      period TEXT NOT NULL,
      highlights_json TEXT NOT NULL DEFAULT '[]',
      tags_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'draft')),
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS education (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      degree TEXT NOT NULL,
      institution TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT '',
      period TEXT NOT NULL,
      score TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS certifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      issuer TEXT NOT NULL,
      date_label TEXT NOT NULL DEFAULT '',
      credential_url TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS achievements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      organization TEXT NOT NULL DEFAULT '',
      year TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT 'cpu',
      tags_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'draft')),
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS testimonials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      author_name TEXT NOT NULL,
      author_role TEXT NOT NULL DEFAULT '',
      company TEXT NOT NULL DEFAULT '',
      quote TEXT NOT NULL,
      avatar_url TEXT NOT NULL DEFAULT '',
      rating INTEGER NOT NULL DEFAULT 5,
      status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'draft')),
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS media_uploads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      original_name TEXT NOT NULL,
      filename TEXT NOT NULL UNIQUE,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      url TEXT NOT NULL,
      kind TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS contact_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS page_visits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      path TEXT NOT NULL,
      project_slug TEXT NOT NULL DEFAULT '',
      referrer TEXT NOT NULL DEFAULT '',
      visited_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS portfolio_snapshots (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      published_json TEXT NOT NULL,
      has_unpublished_changes INTEGER NOT NULL DEFAULT 0,
      draft_updated_at TEXT NOT NULL,
      published_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS smtp_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      host TEXT NOT NULL DEFAULT 'smtp.gmail.com',
      port INTEGER NOT NULL DEFAULT 465,
      secure INTEGER NOT NULL DEFAULT 1,
      user TEXT NOT NULL DEFAULT '',
      pass TEXT NOT NULL DEFAULT '',
      notify_email TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT ''
    );
  `);

  const msgCols = db.prepare("PRAGMA table_info(contact_messages)").all().map((c) => c.name);
  if (!msgCols.includes("email_status")) {
    db.exec("ALTER TABLE contact_messages ADD COLUMN email_status TEXT NOT NULL DEFAULT 'saved_only';");
  }

  return db;
}

function safeParseJson(str, fallback) {
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

function buildPortfolioPayload(db, { includeDrafts = false } = {}) {
  const profileRow = db.prepare("SELECT * FROM profile_settings WHERE id = 1").get();
  const sections = db
    .prepare("SELECT section_key, label, visible, sort_order FROM sections_config ORDER BY sort_order ASC, id ASC")
    .all()
    .map((s) => ({
      section_key: s.section_key,
      label: s.label,
      visible: Boolean(s.visible),
      sort_order: s.sort_order
    }));

  const statusFilter = includeDrafts ? "" : "WHERE status = 'published'";

  const projects = db
    .prepare(`SELECT * FROM projects ${statusFilter} ORDER BY sort_order ASC, id ASC`)
    .all()
    .map((p) => ({
      id: p.id,
      slug: p.slug,
      title: p.title,
      category: p.category,
      summary: p.summary,
      description: p.description,
      tech_stack: safeParseJson(p.tech_stack_json, []),
      highlights: safeParseJson(p.highlights_json, []),
      thumbnail_url: p.thumbnail_url,
      gallery: safeParseJson(p.gallery_json, []),
      video_url: p.video_url,
      github_url: p.github_url,
      demo_url: p.demo_url,
      badge: p.badge,
      featured: Boolean(p.featured),
      status: p.status,
      sort_order: p.sort_order,
      created_at: p.created_at,
      updated_at: p.updated_at
    }));

  const skills = db
    .prepare("SELECT * FROM skills ORDER BY sort_order ASC, id ASC")
    .all();

  const experiences = db
    .prepare(`SELECT * FROM experiences ${statusFilter} ORDER BY sort_order ASC, id ASC`)
    .all()
    .map((e) => ({
      id: e.id,
      role: e.role,
      company: e.company,
      location: e.location,
      period: e.period,
      highlights: safeParseJson(e.highlights_json, []),
      tags: safeParseJson(e.tags_json, []),
      status: e.status,
      sort_order: e.sort_order
    }));

  const education = db
    .prepare("SELECT * FROM education ORDER BY sort_order ASC, id ASC")
    .all();

  const certifications = db
    .prepare("SELECT * FROM certifications ORDER BY sort_order ASC, id ASC")
    .all();

  const achievements = db
    .prepare("SELECT * FROM achievements ORDER BY sort_order ASC, id ASC")
    .all();

  const services = db
    .prepare(`SELECT * FROM services ${statusFilter} ORDER BY sort_order ASC, id ASC`)
    .all()
    .map((s) => ({
      id: s.id,
      title: s.title,
      description: s.description,
      icon: s.icon,
      tags: safeParseJson(s.tags_json, []),
      status: s.status,
      sort_order: s.sort_order
    }));

  const testimonials = db
    .prepare(`SELECT * FROM testimonials ${statusFilter} ORDER BY sort_order ASC, id ASC`)
    .all();

  const profile = profileRow
    ? {
        name: profileRow.name,
        title: profileRow.title,
        tagline: profileRow.tagline,
        bio: profileRow.bio,
        location: profileRow.location,
        email: profileRow.email,
        phone: profileRow.phone,
        availability_text: profileRow.availability_text,
        profile_image_url: profileRow.profile_image_url,
        resume_pdf_url: profileRow.resume_pdf_url,
        seo_title: profileRow.seo_title,
        seo_description: profileRow.seo_description,
        og_image_url: profileRow.og_image_url,
        social_links: safeParseJson(profileRow.social_links_json, []),
        highlights: safeParseJson(profileRow.highlights_json, []),
        updated_at: profileRow.updated_at
      }
    : null;

  return {
    profile,
    sections,
    projects,
    skills,
    experiences,
    education,
    certifications,
    achievements,
    services,
    testimonials
  };
}

function markDraftDirty(db) {
  const now = new Date().toISOString();
  db.prepare(
    "UPDATE portfolio_snapshots SET has_unpublished_changes = 1, draft_updated_at = ? WHERE id = 1"
  ).run(now);
}

function publishPortfolio(db) {
  const now = new Date().toISOString();
  const payload = buildPortfolioPayload(db, { includeDrafts: false });
  const json = JSON.stringify(payload);
  db.prepare(`
    INSERT INTO portfolio_snapshots (id, published_json, has_unpublished_changes, draft_updated_at, published_at)
    VALUES (1, ?, 0, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      published_json = excluded.published_json,
      has_unpublished_changes = 0,
      published_at = excluded.published_at
  `).run(json, now, now);
  return payload;
}

function getPublishedPortfolio(db) {
  const row = db.prepare("SELECT published_json FROM portfolio_snapshots WHERE id = 1").get();
  if (row && row.published_json) {
    return safeParseJson(row.published_json, null) || buildPortfolioPayload(db, { includeDrafts: false });
  }
  return publishPortfolio(db);
}

module.exports = {
  initDatabase,
  safeParseJson,
  buildPortfolioPayload,
  markDraftDirty,
  publishPortfolio,
  getPublishedPortfolio
};
