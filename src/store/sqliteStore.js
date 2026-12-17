"use strict";

const fs = require("node:fs");
const path = require("node:path");
const {
  initDatabase,
  safeParseJson,
  buildPortfolioPayload,
  markDraftDirty,
  publishPortfolio,
  getPublishedPortfolio
} = require("../db");
const { seedDatabase } = require("../seed");
const { sanitizeText, slugify } = require("../security");

function createSqliteStore({ dbPath, uploadsDir }) {
  const db = initDatabase(dbPath);
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  function applySaveAction(publishNow) {
    if (publishNow) {
      publishPortfolio(db);
      return true;
    }
    markDraftDirty(db);
    return false;
  }

  function nextSortOrder(tableName) {
    const row = db.prepare(`SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order FROM ${tableName}`).get();
    return row ? row.next_order : 0;
  }

  function reorderTable(tableName, ids, publishNow) {
    if (Array.isArray(ids)) {
      const stmt = db.prepare(`UPDATE ${tableName} SET sort_order = ? WHERE id = ?`);
      db.exec("BEGIN");
      try {
        ids.forEach((id, idx) => stmt.run(idx, Number(id)));
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    }
    return applySaveAction(publishNow);
  }

  function restoreSnapshotIntoTables(data) {
    const now = new Date().toISOString();
    db.exec("BEGIN");
    try {
      const p = data.profile || {};
      db.prepare(`
        UPDATE profile_settings SET
          name = ?, title = ?, tagline = ?, bio = ?, location = ?, email = ?, phone = ?,
          availability_text = ?, profile_image_url = ?, resume_pdf_url = ?,
          seo_title = ?, seo_description = ?, og_image_url = ?,
          social_links_json = ?, highlights_json = ?, updated_at = ?
        WHERE id = 1
      `).run(
        sanitizeText(p.name, 120) || "Komati Venugopal",
        sanitizeText(p.title, 160),
        sanitizeText(p.tagline, 500),
        sanitizeText(p.bio, 4000),
        sanitizeText(p.location, 160),
        sanitizeText(p.email, 160),
        sanitizeText(p.phone, 60),
        sanitizeText(p.availability_text, 120),
        sanitizeText(p.profile_image_url, 500),
        sanitizeText(p.resume_pdf_url, 500),
        sanitizeText(p.seo_title, 160),
        sanitizeText(p.seo_description, 400),
        sanitizeText(p.og_image_url, 500),
        JSON.stringify(Array.isArray(p.social_links) ? p.social_links : []),
        JSON.stringify(Array.isArray(p.highlights) ? p.highlights : []),
        now
      );

      if (Array.isArray(data.sections)) {
        db.exec("DELETE FROM sections_config");
        const secStmt = db.prepare(
          "INSERT INTO sections_config (section_key, label, visible, sort_order) VALUES (?, ?, ?, ?)"
        );
        data.sections.forEach((s, idx) => {
          secStmt.run(
            sanitizeText(s.section_key, 40),
            sanitizeText(s.label, 80),
            s.visible ? 1 : 0,
            Number.isFinite(s.sort_order) ? s.sort_order : idx
          );
        });
      }

      db.exec("DELETE FROM projects");
      const projStmt = db.prepare(`
        INSERT INTO projects (
          slug, title, category, summary, description, tech_stack_json, highlights_json,
          thumbnail_url, gallery_json, video_url, github_url, demo_url,
          badge, featured, status, sort_order, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      (data.projects || []).forEach((item, idx) => {
        projStmt.run(
          slugify(item.slug || item.title) || `project-${idx}`,
          sanitizeText(item.title, 160),
          sanitizeText(item.category, 80),
          sanitizeText(item.summary, 600),
          sanitizeText(item.description, 5000),
          JSON.stringify(Array.isArray(item.tech_stack) ? item.tech_stack : []),
          JSON.stringify(Array.isArray(item.highlights) ? item.highlights : []),
          sanitizeText(item.thumbnail_url, 500),
          JSON.stringify(Array.isArray(item.gallery) ? item.gallery : []),
          sanitizeText(item.video_url, 500),
          sanitizeText(item.github_url, 500),
          sanitizeText(item.demo_url, 500),
          sanitizeText(item.badge, 80),
          item.featured ? 1 : 0,
          item.status === "draft" ? "draft" : "published",
          idx,
          item.created_at || now,
          now
        );
      });

      db.exec("DELETE FROM skills");
      const skillStmt = db.prepare("INSERT INTO skills (name, category, level, sort_order) VALUES (?, ?, ?, ?)");
      (data.skills || []).forEach((s, idx) => {
        skillStmt.run(sanitizeText(s.name, 80), sanitizeText(s.category, 80), Math.max(0, Math.min(100, Number(s.level ?? 80))), idx);
      });

      db.exec("DELETE FROM experiences");
      const expStmt = db.prepare("INSERT INTO experiences (role, company, location, period, highlights_json, tags_json, status, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
      (data.experiences || []).forEach((e, idx) => {
        expStmt.run(sanitizeText(e.role, 140), sanitizeText(e.company, 140), sanitizeText(e.location, 100), sanitizeText(e.period, 80), JSON.stringify(Array.isArray(e.highlights) ? e.highlights : []), JSON.stringify(Array.isArray(e.tags) ? e.tags : []), e.status === "draft" ? "draft" : "published", idx);
      });

      db.exec("DELETE FROM education");
      const eduStmt = db.prepare("INSERT INTO education (degree, institution, location, period, score, description, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)");
      (data.education || []).forEach((e, idx) => {
        eduStmt.run(sanitizeText(e.degree, 160), sanitizeText(e.institution, 160), sanitizeText(e.location, 120), sanitizeText(e.period, 80), sanitizeText(e.score, 80), sanitizeText(e.description, 1000), idx);
      });

      db.exec("DELETE FROM certifications");
      const certStmt = db.prepare("INSERT INTO certifications (title, issuer, date_label, credential_url, sort_order) VALUES (?, ?, ?, ?, ?)");
      (data.certifications || []).forEach((c, idx) => {
        certStmt.run(sanitizeText(c.title, 160), sanitizeText(c.issuer, 140), sanitizeText(c.date_label, 80), sanitizeText(c.credential_url, 500), idx);
      });

      db.exec("DELETE FROM achievements");
      const achStmt = db.prepare("INSERT INTO achievements (title, organization, year, description, sort_order) VALUES (?, ?, ?, ?, ?)");
      (data.achievements || []).forEach((a, idx) => {
        achStmt.run(sanitizeText(a.title, 180), sanitizeText(a.organization, 140), sanitizeText(a.year, 40), sanitizeText(a.description, 1000), idx);
      });

      db.exec("DELETE FROM services");
      const srvStmt = db.prepare("INSERT INTO services (title, description, icon, tags_json, status, sort_order) VALUES (?, ?, ?, ?, ?, ?)");
      (data.services || []).forEach((s, idx) => {
        srvStmt.run(sanitizeText(s.title, 140), sanitizeText(s.description, 1000), sanitizeText(s.icon, 40) || "cpu", JSON.stringify(Array.isArray(s.tags) ? s.tags : []), s.status === "draft" ? "draft" : "published", idx);
      });

      db.exec("DELETE FROM testimonials");
      const testStmt = db.prepare("INSERT INTO testimonials (author_name, author_role, company, quote, avatar_url, rating, status, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
      (data.testimonials || []).forEach((t, idx) => {
        testStmt.run(sanitizeText(t.author_name, 120), sanitizeText(t.author_role, 120), sanitizeText(t.company, 120), sanitizeText(t.quote, 1500), sanitizeText(t.avatar_url, 500), Math.max(1, Math.min(5, Number(t.rating ?? 5))), t.status === "draft" ? "draft" : "published", idx);
      });

      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

  return {
    mode: "sqlite",
    rawDb: db,

    async ensureSeeded({ adminUsername, adminPassword }) {
      seedDatabase(db, { adminUsername, adminPassword });
    },

    async getAdminByUsername(username) {
      return db.prepare("SELECT * FROM admin_users WHERE username = ?").get(username);
    },

    async getAdminById(id) {
      return db.prepare("SELECT * FROM admin_users WHERE id = ?").get(id);
    },

    async updateAdminPassword(id, passwordHash) {
      db.prepare("UPDATE admin_users SET password_hash = ?, updated_at = ? WHERE id = ?").run(
        passwordHash,
        new Date().toISOString(),
        id
      );
    },

    async getPublishedPortfolio() {
      return getPublishedPortfolio(db);
    },

    async getDraftPortfolio() {
      const data = buildPortfolioPayload(db, { includeDrafts: true });
      const snapshot = db
        .prepare("SELECT has_unpublished_changes, draft_updated_at, published_at FROM portfolio_snapshots WHERE id = 1")
        .get();
      return {
        ...data,
        snapshot: snapshot
          ? {
              has_unpublished_changes: Boolean(snapshot.has_unpublished_changes),
              draft_updated_at: snapshot.draft_updated_at,
              published_at: snapshot.published_at
            }
          : null
      };
    },

    async publishPortfolio() {
      return publishPortfolio(db);
    },

    async discardDraft() {
      const row = db.prepare("SELECT published_json FROM portfolio_snapshots WHERE id = 1").get();
      if (!row || !row.published_json) throw new Error("No published snapshot available to restore.");
      const snapshot = safeParseJson(row.published_json, null);
      if (!snapshot) throw new Error("Published snapshot is invalid.");
      restoreSnapshotIntoTables(snapshot);
      db.prepare("UPDATE portfolio_snapshots SET has_unpublished_changes = 0 WHERE id = 1").run();
    },

    async recordVisit({ path: reqPath, project_slug, referrer }) {
      db.prepare("INSERT INTO page_visits (path, project_slug, referrer, visited_at) VALUES (?, ?, ?, ?)").run(
        reqPath,
        project_slug,
        referrer,
        new Date().toISOString()
      );
    },

    async getOverview() {
      const counts = {
        projects_published: db.prepare("SELECT COUNT(*) AS c FROM projects WHERE status = 'published'").get().c,
        projects_draft: db.prepare("SELECT COUNT(*) AS c FROM projects WHERE status = 'draft'").get().c,
        skills: db.prepare("SELECT COUNT(*) AS c FROM skills").get().c,
        experiences: db.prepare("SELECT COUNT(*) AS c FROM experiences").get().c,
        education: db.prepare("SELECT COUNT(*) AS c FROM education").get().c,
        certifications: db.prepare("SELECT COUNT(*) AS c FROM certifications").get().c,
        achievements: db.prepare("SELECT COUNT(*) AS c FROM achievements").get().c,
        services: db.prepare("SELECT COUNT(*) AS c FROM services").get().c,
        testimonials: db.prepare("SELECT COUNT(*) AS c FROM testimonials").get().c,
        media: db.prepare("SELECT COUNT(*) AS c FROM media_uploads").get().c,
        unread_messages: db.prepare("SELECT COUNT(*) AS c FROM contact_messages WHERE is_read = 0").get().c,
        total_messages: db.prepare("SELECT COUNT(*) AS c FROM contact_messages").get().c
      };
      const snapshot = db
        .prepare("SELECT has_unpublished_changes, draft_updated_at, published_at FROM portfolio_snapshots WHERE id = 1")
        .get();
      const totalVisits = db.prepare("SELECT COUNT(*) AS c FROM page_visits").get().c;
      const since7d = new Date(Date.now() - 7 * 86400000).toISOString();
      const since14d = new Date(Date.now() - 14 * 86400000).toISOString();
      const visits7d = db.prepare("SELECT COUNT(*) AS c FROM page_visits WHERE visited_at >= ?").get(since7d).c;
      const daily = db
        .prepare("SELECT substr(visited_at, 1, 10) AS day, COUNT(*) AS count FROM page_visits WHERE visited_at >= ? GROUP BY day ORDER BY day ASC")
        .all(since14d);
      const topProjects = db
        .prepare("SELECT project_slug, COUNT(*) AS views FROM page_visits WHERE project_slug != '' GROUP BY project_slug ORDER BY views DESC LIMIT 5")
        .all();

      return {
        counts,
        snapshot: snapshot
          ? {
              has_unpublished_changes: Boolean(snapshot.has_unpublished_changes),
              draft_updated_at: snapshot.draft_updated_at,
              published_at: snapshot.published_at
            }
          : null,
        analytics: { total_visits: totalVisits, visits_7d: visits7d, daily, top_projects: topProjects }
      };
    },

    async createContactMessage({ name, email, subject, message }) {
      const info = db
        .prepare("INSERT INTO contact_messages (name, email, subject, message, is_read, email_status, created_at) VALUES (?, ?, ?, ?, 0, 'pending', ?)")
        .run(name, email, subject, message, new Date().toISOString());
      return info.lastInsertRowid;
    },

    async updateContactMessageEmailStatus(id, status) {
      db.prepare("UPDATE contact_messages SET email_status = ? WHERE id = ?").run(status, id);
    },

    async listContactMessages() {
      return db.prepare("SELECT * FROM contact_messages ORDER BY id DESC").all();
    },

    async setContactMessageRead(id, isRead) {
      db.prepare("UPDATE contact_messages SET is_read = ? WHERE id = ?").run(isRead ? 1 : 0, Number(id));
    },

    async deleteContactMessage(id) {
      db.prepare("DELETE FROM contact_messages WHERE id = ?").run(Number(id));
    },

    async getSmtpRowAndProfile() {
      const row = db.prepare("SELECT * FROM smtp_settings WHERE id = 1").get();
      const profile = db.prepare("SELECT email, name FROM profile_settings WHERE id = 1").get();
      return { row, profile };
    },

    async saveSmtpSettings({ host, port, secure, user, pass, notify_email }) {
      const existing = db.prepare("SELECT pass FROM smtp_settings WHERE id = 1").get();
      const finalPass = typeof pass === "string" && pass.length > 0 ? pass : existing?.pass || "";
      db.prepare(`
        INSERT INTO smtp_settings (id, host, port, secure, user, pass, notify_email, updated_at)
        VALUES (1, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          host = excluded.host, port = excluded.port, secure = excluded.secure,
          user = excluded.user, pass = excluded.pass, notify_email = excluded.notify_email, updated_at = excluded.updated_at
      `).run(host, port, secure ? 1 : 0, user, finalPass, notify_email, new Date().toISOString());
    },

    async updateProfile(data, { publishNow }) {
      db.prepare(`
        UPDATE profile_settings SET
          name = ?, title = ?, tagline = ?, bio = ?, location = ?, email = ?, phone = ?,
          availability_text = ?, profile_image_url = ?, resume_pdf_url = ?,
          seo_title = ?, seo_description = ?, og_image_url = ?,
          social_links_json = ?, highlights_json = ?, updated_at = ?
        WHERE id = 1
      `).run(
        data.name, data.title, data.tagline, data.bio, data.location, data.email, data.phone,
        data.availability_text, data.profile_image_url, data.resume_pdf_url,
        data.seo_title, data.seo_description, data.og_image_url,
        JSON.stringify(data.social_links), JSON.stringify(data.highlights), new Date().toISOString()
      );
      return applySaveAction(publishNow);
    },

    async updateSections(sections, { publishNow }) {
      const stmt = db.prepare("UPDATE sections_config SET label = ?, visible = ?, sort_order = ? WHERE section_key = ?");
      db.exec("BEGIN");
      try {
        sections.forEach((sec, idx) => {
          stmt.run(sec.label, sec.visible ? 1 : 0, idx, sec.section_key);
        });
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      return applySaveAction(publishNow);
    },

    async findProjectBySlug(slug, excludeId = null) {
      if (excludeId !== null) {
        return db.prepare("SELECT id FROM projects WHERE slug = ? AND id != ?").get(slug, Number(excludeId));
      }
      return db.prepare("SELECT id FROM projects WHERE slug = ?").get(slug);
    },

    async createProject(data, { publishNow }) {
      const now = new Date().toISOString();
      const info = db
        .prepare(`
          INSERT INTO projects (
            slug, title, category, summary, description, tech_stack_json, highlights_json,
            thumbnail_url, gallery_json, video_url, github_url, demo_url,
            badge, featured, status, sort_order, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          data.slug, data.title, data.category, data.summary, data.description,
          JSON.stringify(data.tech_stack), JSON.stringify(data.highlights),
          data.thumbnail_url, JSON.stringify(data.gallery), data.video_url, data.github_url, data.demo_url,
          data.badge, data.featured ? 1 : 0, data.status, nextSortOrder("projects"), now, now
        );
      const published = applySaveAction(publishNow);
      return { id: info.lastInsertRowid, slug: data.slug, published };
    },

    async updateProject(id, data, { publishNow }) {
      db.prepare(`
        UPDATE projects SET
          slug = ?, title = ?, category = ?, summary = ?, description = ?,
          tech_stack_json = ?, highlights_json = ?, thumbnail_url = ?, gallery_json = ?,
          video_url = ?, github_url = ?, demo_url = ?, badge = ?, featured = ?, status = ?, updated_at = ?
        WHERE id = ?
      `).run(
        data.slug, data.title, data.category, data.summary, data.description,
        JSON.stringify(data.tech_stack), JSON.stringify(data.highlights),
        data.thumbnail_url, JSON.stringify(data.gallery), data.video_url, data.github_url, data.demo_url,
        data.badge, data.featured ? 1 : 0, data.status, new Date().toISOString(), Number(id)
      );
      return applySaveAction(publishNow);
    },

    async deleteProject(id, { publishNow }) {
      db.prepare("DELETE FROM projects WHERE id = ?").run(Number(id));
      return applySaveAction(publishNow);
    },

    async reorderProjects(ids, { publishNow }) {
      return reorderTable("projects", ids, publishNow);
    },

    async createSkill(data, { publishNow }) {
      const info = db.prepare("INSERT INTO skills (name, category, level, sort_order) VALUES (?, ?, ?, ?)").run(
        data.name, data.category, data.level, nextSortOrder("skills")
      );
      return { id: info.lastInsertRowid, published: applySaveAction(publishNow) };
    },
    async updateSkill(id, data, { publishNow }) {
      db.prepare("UPDATE skills SET name = ?, category = ?, level = ? WHERE id = ?").run(data.name, data.category, data.level, Number(id));
      return applySaveAction(publishNow);
    },
    async deleteSkill(id, { publishNow }) {
      db.prepare("DELETE FROM skills WHERE id = ?").run(Number(id));
      return applySaveAction(publishNow);
    },
    async reorderSkills(ids, { publishNow }) {
      return reorderTable("skills", ids, publishNow);
    },

    async createExperience(data, { publishNow }) {
      const info = db.prepare("INSERT INTO experiences (role, company, location, period, highlights_json, tags_json, status, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
        data.role, data.company, data.location, data.period, JSON.stringify(data.highlights), JSON.stringify(data.tags), data.status, nextSortOrder("experiences")
      );
      return { id: info.lastInsertRowid, published: applySaveAction(publishNow) };
    },
    async updateExperience(id, data, { publishNow }) {
      db.prepare("UPDATE experiences SET role = ?, company = ?, location = ?, period = ?, highlights_json = ?, tags_json = ?, status = ? WHERE id = ?").run(
        data.role, data.company, data.location, data.period, JSON.stringify(data.highlights), JSON.stringify(data.tags), data.status, Number(id)
      );
      return applySaveAction(publishNow);
    },
    async deleteExperience(id, { publishNow }) {
      db.prepare("DELETE FROM experiences WHERE id = ?").run(Number(id));
      return applySaveAction(publishNow);
    },
    async reorderExperiences(ids, { publishNow }) {
      return reorderTable("experiences", ids, publishNow);
    },

    async createEducation(data, { publishNow }) {
      const info = db.prepare("INSERT INTO education (degree, institution, location, period, score, description, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
        data.degree, data.institution, data.location, data.period, data.score, data.description, nextSortOrder("education")
      );
      return { id: info.lastInsertRowid, published: applySaveAction(publishNow) };
    },
    async updateEducation(id, data, { publishNow }) {
      db.prepare("UPDATE education SET degree = ?, institution = ?, location = ?, period = ?, score = ?, description = ? WHERE id = ?").run(
        data.degree, data.institution, data.location, data.period, data.score, data.description, Number(id)
      );
      return applySaveAction(publishNow);
    },
    async deleteEducation(id, { publishNow }) {
      db.prepare("DELETE FROM education WHERE id = ?").run(Number(id));
      return applySaveAction(publishNow);
    },
    async reorderEducation(ids, { publishNow }) {
      return reorderTable("education", ids, publishNow);
    },

    async createCertification(data, { publishNow }) {
      const info = db.prepare("INSERT INTO certifications (title, issuer, date_label, credential_url, sort_order) VALUES (?, ?, ?, ?, ?)").run(
        data.title, data.issuer, data.date_label, data.credential_url, nextSortOrder("certifications")
      );
      return { id: info.lastInsertRowid, published: applySaveAction(publishNow) };
    },
    async updateCertification(id, data, { publishNow }) {
      db.prepare("UPDATE certifications SET title = ?, issuer = ?, date_label = ?, credential_url = ? WHERE id = ?").run(
        data.title, data.issuer, data.date_label, data.credential_url, Number(id)
      );
      return applySaveAction(publishNow);
    },
    async deleteCertification(id, { publishNow }) {
      db.prepare("DELETE FROM certifications WHERE id = ?").run(Number(id));
      return applySaveAction(publishNow);
    },
    async reorderCertifications(ids, { publishNow }) {
      return reorderTable("certifications", ids, publishNow);
    },

    async createAchievement(data, { publishNow }) {
      const info = db.prepare("INSERT INTO achievements (title, organization, year, description, sort_order) VALUES (?, ?, ?, ?, ?)").run(
        data.title, data.organization, data.year, data.description, nextSortOrder("achievements")
      );
      return { id: info.lastInsertRowid, published: applySaveAction(publishNow) };
    },
    async updateAchievement(id, data, { publishNow }) {
      db.prepare("UPDATE achievements SET title = ?, organization = ?, year = ?, description = ? WHERE id = ?").run(
        data.title, data.organization, data.year, data.description, Number(id)
      );
      return applySaveAction(publishNow);
    },
    async deleteAchievement(id, { publishNow }) {
      db.prepare("DELETE FROM achievements WHERE id = ?").run(Number(id));
      return applySaveAction(publishNow);
    },
    async reorderAchievements(ids, { publishNow }) {
      return reorderTable("achievements", ids, publishNow);
    },

    async createService(data, { publishNow }) {
      const info = db.prepare("INSERT INTO services (title, description, icon, tags_json, status, sort_order) VALUES (?, ?, ?, ?, ?, ?)").run(
        data.title, data.description, data.icon, JSON.stringify(data.tags), data.status, nextSortOrder("services")
      );
      return { id: info.lastInsertRowid, published: applySaveAction(publishNow) };
    },
    async updateService(id, data, { publishNow }) {
      db.prepare("UPDATE services SET title = ?, description = ?, icon = ?, tags_json = ?, status = ? WHERE id = ?").run(
        data.title, data.description, data.icon, JSON.stringify(data.tags), data.status, Number(id)
      );
      return applySaveAction(publishNow);
    },
    async deleteService(id, { publishNow }) {
      db.prepare("DELETE FROM services WHERE id = ?").run(Number(id));
      return applySaveAction(publishNow);
    },
    async reorderServices(ids, { publishNow }) {
      return reorderTable("services", ids, publishNow);
    },

    async createTestimonial(data, { publishNow }) {
      const info = db.prepare("INSERT INTO testimonials (author_name, author_role, company, quote, avatar_url, rating, status, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
        data.author_name, data.author_role, data.company, data.quote, data.avatar_url, data.rating, data.status, nextSortOrder("testimonials")
      );
      return { id: info.lastInsertRowid, published: applySaveAction(publishNow) };
    },
    async updateTestimonial(id, data, { publishNow }) {
      db.prepare("UPDATE testimonials SET author_name = ?, author_role = ?, company = ?, quote = ?, avatar_url = ?, rating = ?, status = ? WHERE id = ?").run(
        data.author_name, data.author_role, data.company, data.quote, data.avatar_url, data.rating, data.status, Number(id)
      );
      return applySaveAction(publishNow);
    },
    async deleteTestimonial(id, { publishNow }) {
      db.prepare("DELETE FROM testimonials WHERE id = ?").run(Number(id));
      return applySaveAction(publishNow);
    },
    async reorderTestimonials(ids, { publishNow }) {
      return reorderTable("testimonials", ids, publishNow);
    },

    async listMedia() {
      return db.prepare("SELECT * FROM media_uploads ORDER BY id DESC").all();
    },

    async createSignedUpload() {
      return { mode: "direct" };
    },

    async saveUploadedBuffer({ buffer, originalName, filename, mimeType, sizeBytes, kind }) {
      const fullPath = path.join(uploadsDir, path.basename(filename));
      fs.writeFileSync(fullPath, buffer);
      const url = `/uploads/${filename}`;
      const now = new Date().toISOString();
      const info = db
        .prepare("INSERT INTO media_uploads (original_name, filename, mime_type, size_bytes, url, kind, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(originalName, filename, mimeType, sizeBytes, url, kind, now);
      return { id: info.lastInsertRowid, original_name: originalName, filename, mime_type: mimeType, size_bytes: sizeBytes, url, kind, created_at: now };
    },

    async registerCompletedUpload({ originalName, filename, mimeType, sizeBytes, url, kind }) {
      const now = new Date().toISOString();
      const info = db
        .prepare("INSERT INTO media_uploads (original_name, filename, mime_type, size_bytes, url, kind, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(originalName, filename, mimeType, sizeBytes, url, kind, now);
      return { id: info.lastInsertRowid, original_name: originalName, filename, mime_type: mimeType, size_bytes: sizeBytes, url, kind, created_at: now };
    },

    async deleteMediaById(id) {
      const row = db.prepare("SELECT * FROM media_uploads WHERE id = ?").get(Number(id));
      if (!row) return false;
      const fullPath = path.join(uploadsDir, path.basename(row.filename));
      if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
      db.prepare("DELETE FROM media_uploads WHERE id = ?").run(Number(id));
      return true;
    },

    async exportBackup() {
      const portfolio = buildPortfolioPayload(db, { includeDrafts: true });
      const media = db.prepare("SELECT * FROM media_uploads ORDER BY id ASC").all();
      return { version: 1, exported_at: new Date().toISOString(), portfolio, media };
    },

    async restoreBackup(snapshotData, { publishNow }) {
      restoreSnapshotIntoTables(snapshotData);
      applySaveAction(publishNow);
    },

    async close() {
      db.close();
    }
  };
}

module.exports = { createSqliteStore };
