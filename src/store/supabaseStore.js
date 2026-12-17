"use strict";

const { createClient } = require("@supabase/supabase-js");
const { getInitialSeedData } = require("../seedData");
const { hashPassword, sanitizeText, slugify } = require("../security");

const BUCKET = "portfolio";

function safeParseJson(str, fallback) {
  if (typeof str !== "string") return str ?? fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

function must(res, context) {
  if (res.error) {
    throw new Error(`${context}: ${res.error.message}`);
  }
  return res.data;
}

function createSupabaseStore({ supabaseUrl, serviceRoleKey }) {
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  let seedPromise = null;

  async function buildPortfolioPayload({ includeDrafts = false } = {}) {
    const applyStatus = (q) => (includeDrafts ? q : q.eq("status", "published"));

    const [
      profileRes,
      sectionsRes,
      projectsRes,
      skillsRes,
      experiencesRes,
      educationRes,
      certificationsRes,
      achievementsRes,
      servicesRes,
      testimonialsRes
    ] = await Promise.all([
      supabase.from("profile_settings").select("*").eq("id", 1).maybeSingle(),
      supabase.from("sections_config").select("section_key, label, visible, sort_order").order("sort_order", { ascending: true }).order("id", { ascending: true }),
      applyStatus(supabase.from("projects").select("*").order("sort_order", { ascending: true }).order("id", { ascending: true })),
      supabase.from("skills").select("*").order("sort_order", { ascending: true }).order("id", { ascending: true }),
      applyStatus(supabase.from("experiences").select("*").order("sort_order", { ascending: true }).order("id", { ascending: true })),
      supabase.from("education").select("*").order("sort_order", { ascending: true }).order("id", { ascending: true }),
      supabase.from("certifications").select("*").order("sort_order", { ascending: true }).order("id", { ascending: true }),
      supabase.from("achievements").select("*").order("sort_order", { ascending: true }).order("id", { ascending: true }),
      applyStatus(supabase.from("services").select("*").order("sort_order", { ascending: true }).order("id", { ascending: true })),
      applyStatus(supabase.from("testimonials").select("*").order("sort_order", { ascending: true }).order("id", { ascending: true }))
    ]);

    const profileRow = must(profileRes, "load profile");
    const sections = must(sectionsRes, "load sections").map((s) => ({
      section_key: s.section_key,
      label: s.label,
      visible: Boolean(s.visible),
      sort_order: s.sort_order
    }));

    const projects = must(projectsRes, "load projects").map((p) => ({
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

    const skills = must(skillsRes, "load skills");
    const experiences = must(experiencesRes, "load experiences").map((e) => ({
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

    const education = must(educationRes, "load education");
    const certifications = must(certificationsRes, "load certifications");
    const achievements = must(achievementsRes, "load achievements");
    const services = must(servicesRes, "load services").map((s) => ({
      id: s.id,
      title: s.title,
      description: s.description,
      icon: s.icon,
      tags: safeParseJson(s.tags_json, []),
      status: s.status,
      sort_order: s.sort_order
    }));
    const testimonials = must(testimonialsRes, "load testimonials");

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

  async function markDraftDirty() {
    const now = new Date().toISOString();
    const res = await supabase
      .from("portfolio_snapshots")
      .update({ has_unpublished_changes: 1, draft_updated_at: now })
      .eq("id", 1);
    must(res, "mark draft dirty");
  }

  async function publishPortfolio() {
    const now = new Date().toISOString();
    const payload = await buildPortfolioPayload({ includeDrafts: false });
    const res = await supabase.from("portfolio_snapshots").upsert(
      {
        id: 1,
        published_json: JSON.stringify(payload),
        has_unpublished_changes: 0,
        draft_updated_at: now,
        published_at: now
      },
      { onConflict: "id" }
    );
    must(res, "publish portfolio");
    return payload;
  }

  async function applySaveAction(publishNow) {
    if (publishNow) {
      await publishPortfolio();
      return true;
    }
    await markDraftDirty();
    return false;
  }

  async function nextSortOrder(table) {
    const res = await supabase
      .from(table)
      .select("sort_order")
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    const row = must(res, `nextSortOrder ${table}`);
    return row ? Number(row.sort_order) + 1 : 0;
  }

  async function reorderTable(table, ids, publishNow) {
    if (Array.isArray(ids)) {
      await Promise.all(
        ids.map((id, idx) =>
          supabase.from(table).update({ sort_order: idx }).eq("id", Number(id)).then((r) => must(r, `reorder ${table}`))
        )
      );
    }
    return applySaveAction(publishNow);
  }

  async function restoreSnapshotIntoTables(data) {
    const now = new Date().toISOString();
    const p = data.profile || {};
    must(
      await supabase.from("profile_settings").upsert(
        {
          id: 1,
          name: sanitizeText(p.name, 120) || "Komati Venugopal",
          title: sanitizeText(p.title, 160),
          tagline: sanitizeText(p.tagline, 500),
          bio: sanitizeText(p.bio, 4000),
          location: sanitizeText(p.location, 160),
          email: sanitizeText(p.email, 160),
          phone: sanitizeText(p.phone, 60),
          availability_text: sanitizeText(p.availability_text, 120),
          profile_image_url: sanitizeText(p.profile_image_url, 500),
          resume_pdf_url: sanitizeText(p.resume_pdf_url, 500),
          seo_title: sanitizeText(p.seo_title, 160),
          seo_description: sanitizeText(p.seo_description, 400),
          og_image_url: sanitizeText(p.og_image_url, 500),
          social_links_json: JSON.stringify(Array.isArray(p.social_links) ? p.social_links : []),
          highlights_json: JSON.stringify(Array.isArray(p.highlights) ? p.highlights : []),
          updated_at: now
        },
        { onConflict: "id" }
      ),
      "restore profile"
    );

    if (Array.isArray(data.sections)) {
      must(await supabase.from("sections_config").delete().neq("id", -1), "clear sections");
      if (data.sections.length) {
        must(
          await supabase.from("sections_config").insert(
            data.sections.map((s, idx) => ({
              section_key: sanitizeText(s.section_key, 40),
              label: sanitizeText(s.label, 80),
              visible: s.visible ? 1 : 0,
              sort_order: Number.isFinite(s.sort_order) ? s.sort_order : idx
            }))
          ),
          "restore sections"
        );
      }
    }

    const replaceRows = async (table, rows) => {
      must(await supabase.from(table).delete().neq("id", -1), `clear ${table}`);
      if (rows.length) {
        must(await supabase.from(table).insert(rows), `restore ${table}`);
      }
    };

    await replaceRows(
      "projects",
      (data.projects || []).map((item, idx) => ({
        slug: slugify(item.slug || item.title) || `project-${idx}`,
        title: sanitizeText(item.title, 160),
        category: sanitizeText(item.category, 80),
        summary: sanitizeText(item.summary, 600),
        description: sanitizeText(item.description, 5000),
        tech_stack_json: JSON.stringify(Array.isArray(item.tech_stack) ? item.tech_stack : []),
        highlights_json: JSON.stringify(Array.isArray(item.highlights) ? item.highlights : []),
        thumbnail_url: sanitizeText(item.thumbnail_url, 500),
        gallery_json: JSON.stringify(Array.isArray(item.gallery) ? item.gallery : []),
        video_url: sanitizeText(item.video_url, 500),
        github_url: sanitizeText(item.github_url, 500),
        demo_url: sanitizeText(item.demo_url, 500),
        badge: sanitizeText(item.badge, 80),
        featured: item.featured ? 1 : 0,
        status: item.status === "draft" ? "draft" : "published",
        sort_order: idx,
        created_at: item.created_at || now,
        updated_at: now
      }))
    );

    await replaceRows(
      "skills",
      (data.skills || []).map((s, idx) => ({
        name: sanitizeText(s.name, 80),
        category: sanitizeText(s.category, 80),
        level: Math.max(0, Math.min(100, Number(s.level ?? 80))),
        sort_order: idx
      }))
    );

    await replaceRows(
      "experiences",
      (data.experiences || []).map((e, idx) => ({
        role: sanitizeText(e.role, 140),
        company: sanitizeText(e.company, 140),
        location: sanitizeText(e.location, 100),
        period: sanitizeText(e.period, 80),
        highlights_json: JSON.stringify(Array.isArray(e.highlights) ? e.highlights : []),
        tags_json: JSON.stringify(Array.isArray(e.tags) ? e.tags : []),
        status: e.status === "draft" ? "draft" : "published",
        sort_order: idx
      }))
    );

    await replaceRows(
      "education",
      (data.education || []).map((e, idx) => ({
        degree: sanitizeText(e.degree, 160),
        institution: sanitizeText(e.institution, 160),
        location: sanitizeText(e.location, 120),
        period: sanitizeText(e.period, 80),
        score: sanitizeText(e.score, 80),
        description: sanitizeText(e.description, 1000),
        sort_order: idx
      }))
    );

    await replaceRows(
      "certifications",
      (data.certifications || []).map((c, idx) => ({
        title: sanitizeText(c.title, 160),
        issuer: sanitizeText(c.issuer, 140),
        date_label: sanitizeText(c.date_label, 80),
        credential_url: sanitizeText(c.credential_url, 500),
        sort_order: idx
      }))
    );

    await replaceRows(
      "achievements",
      (data.achievements || []).map((a, idx) => ({
        title: sanitizeText(a.title, 180),
        organization: sanitizeText(a.organization, 140),
        year: sanitizeText(a.year, 40),
        description: sanitizeText(a.description, 1000),
        sort_order: idx
      }))
    );

    await replaceRows(
      "services",
      (data.services || []).map((s, idx) => ({
        title: sanitizeText(s.title, 140),
        description: sanitizeText(s.description, 1000),
        icon: sanitizeText(s.icon, 40) || "cpu",
        tags_json: JSON.stringify(Array.isArray(s.tags) ? s.tags : []),
        status: s.status === "draft" ? "draft" : "published",
        sort_order: idx
      }))
    );

    await replaceRows(
      "testimonials",
      (data.testimonials || []).map((t, idx) => ({
        author_name: sanitizeText(t.author_name, 120),
        author_role: sanitizeText(t.author_role, 120),
        company: sanitizeText(t.company, 120),
        quote: sanitizeText(t.quote, 1500),
        avatar_url: sanitizeText(t.avatar_url, 500),
        rating: Math.max(1, Math.min(5, Number(t.rating ?? 5))),
        status: t.status === "draft" ? "draft" : "published",
        sort_order: idx
      }))
    );
  }

  async function runSeed({ adminUsername, adminPassword }) {
    const now = new Date().toISOString();
    const seed = getInitialSeedData();

    const adminRes = await supabase.from("admin_users").select("id").limit(1);
    const admins = must(adminRes, "check admin_users");
    if (admins.length === 0) {
      must(
        await supabase.from("admin_users").insert({
          username: adminUsername,
          password_hash: hashPassword(adminPassword),
          updated_at: now
        }),
        "seed admin_users"
      );
    }

    const profRes = await supabase.from("profile_settings").select("id").eq("id", 1).maybeSingle();
    const prof = must(profRes, "check profile_settings");
    if (!prof) {
      await restoreSnapshotIntoTables(seed);
      await publishPortfolio();
    } else {
      const snapRes = await supabase.from("portfolio_snapshots").select("id").eq("id", 1).maybeSingle();
      if (!must(snapRes, "check snapshot")) {
        await publishPortfolio();
      }
    }
  }

  return {
    mode: "supabase",

    async ensureSeeded(creds) {
      if (!seedPromise) {
        seedPromise = runSeed(creds).catch((err) => {
          seedPromise = null;
          throw err;
        });
      }
      return seedPromise;
    },

    async getAdminByUsername(username) {
      const res = await supabase.from("admin_users").select("*").eq("username", username).maybeSingle();
      return must(res, "getAdminByUsername");
    },

    async getAdminById(id) {
      const res = await supabase.from("admin_users").select("*").eq("id", id).maybeSingle();
      return must(res, "getAdminById");
    },

    async updateAdminPassword(id, passwordHash) {
      must(
        await supabase
          .from("admin_users")
          .update({ password_hash: passwordHash, updated_at: new Date().toISOString() })
          .eq("id", id),
        "updateAdminPassword"
      );
    },

    async getPublishedPortfolio() {
      const res = await supabase.from("portfolio_snapshots").select("published_json").eq("id", 1).maybeSingle();
      const row = must(res, "getPublishedPortfolio");
      if (row && row.published_json) {
        return safeParseJson(row.published_json, null) || buildPortfolioPayload({ includeDrafts: false });
      }
      return publishPortfolio();
    },

    async getDraftPortfolio() {
      const [data, snapRes] = await Promise.all([
        buildPortfolioPayload({ includeDrafts: true }),
        supabase.from("portfolio_snapshots").select("has_unpublished_changes, draft_updated_at, published_at").eq("id", 1).maybeSingle()
      ]);
      const snapshot = must(snapRes, "getDraftPortfolio snapshot");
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

    publishPortfolio,

    async discardDraft() {
      const res = await supabase.from("portfolio_snapshots").select("published_json").eq("id", 1).maybeSingle();
      const row = must(res, "discardDraft");
      if (!row || !row.published_json) throw new Error("No published snapshot available to restore.");
      const snapshot = safeParseJson(row.published_json, null);
      if (!snapshot) throw new Error("Published snapshot is invalid.");
      await restoreSnapshotIntoTables(snapshot);
      must(
        await supabase.from("portfolio_snapshots").update({ has_unpublished_changes: 0 }).eq("id", 1),
        "clear dirty flag"
      );
    },

    async recordVisit({ path: reqPath, project_slug, referrer }) {
      must(
        await supabase.from("page_visits").insert({
          path: reqPath,
          project_slug,
          referrer,
          visited_at: new Date().toISOString()
        }),
        "recordVisit"
      );
    },

    async getOverview() {
      const since7d = new Date(Date.now() - 7 * 86400000).toISOString();
      const since14d = new Date(Date.now() - 14 * 86400000).toISOString();

      const countOf = async (table, filterFn) => {
        let q = supabase.from(table).select("*", { count: "exact", head: true });
        if (filterFn) q = filterFn(q);
        const res = await q;
        if (res.error) throw new Error(`count ${table}: ${res.error.message}`);
        return res.count || 0;
      };

      const [
        projects_published,
        projects_draft,
        skills,
        experiences,
        education,
        certifications,
        achievements,
        services,
        testimonials,
        media,
        unread_messages,
        total_messages,
        total_visits,
        visits_7d,
        snapRes,
        recentVisitsRes,
        projVisitsRes
      ] = await Promise.all([
        countOf("projects", (q) => q.eq("status", "published")),
        countOf("projects", (q) => q.eq("status", "draft")),
        countOf("skills"),
        countOf("experiences"),
        countOf("education"),
        countOf("certifications"),
        countOf("achievements"),
        countOf("services"),
        countOf("testimonials"),
        countOf("media_uploads"),
        countOf("contact_messages", (q) => q.eq("is_read", 0)),
        countOf("contact_messages"),
        countOf("page_visits"),
        countOf("page_visits", (q) => q.gte("visited_at", since7d)),
        supabase.from("portfolio_snapshots").select("has_unpublished_changes, draft_updated_at, published_at").eq("id", 1).maybeSingle(),
        supabase.from("page_visits").select("visited_at").gte("visited_at", since14d),
        supabase.from("page_visits").select("project_slug").neq("project_slug", "")
      ]);

      const dailyMap = new Map();
      for (const v of must(recentVisitsRes, "recent visits")) {
        const day = String(v.visited_at || "").slice(0, 10);
        if (day) dailyMap.set(day, (dailyMap.get(day) || 0) + 1);
      }
      const daily = Array.from(dailyMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([day, count]) => ({ day, count }));

      const projMap = new Map();
      for (const v of must(projVisitsRes, "project visits")) {
        if (v.project_slug) projMap.set(v.project_slug, (projMap.get(v.project_slug) || 0) + 1);
      }
      const top_projects = Array.from(projMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([project_slug, views]) => ({ project_slug, views }));

      const snapshot = must(snapRes, "overview snapshot");
      return {
        counts: {
          projects_published,
          projects_draft,
          skills,
          experiences,
          education,
          certifications,
          achievements,
          services,
          testimonials,
          media,
          unread_messages,
          total_messages
        },
        snapshot: snapshot
          ? {
              has_unpublished_changes: Boolean(snapshot.has_unpublished_changes),
              draft_updated_at: snapshot.draft_updated_at,
              published_at: snapshot.published_at
            }
          : null,
        analytics: { total_visits, visits_7d, daily, top_projects }
      };
    },

    async createContactMessage({ name, email, subject, message }) {
      const res = await supabase
        .from("contact_messages")
        .insert({
          name,
          email,
          subject,
          message,
          is_read: 0,
          email_status: "pending",
          created_at: new Date().toISOString()
        })
        .select("id")
        .single();
      return must(res, "createContactMessage").id;
    },

    async updateContactMessageEmailStatus(id, status) {
      must(
        await supabase.from("contact_messages").update({ email_status: status }).eq("id", id),
        "updateContactMessageEmailStatus"
      );
    },

    async listContactMessages() {
      const res = await supabase.from("contact_messages").select("*").order("id", { ascending: false });
      return must(res, "listContactMessages");
    },

    async setContactMessageRead(id, isRead) {
      must(
        await supabase.from("contact_messages").update({ is_read: isRead ? 1 : 0 }).eq("id", Number(id)),
        "setContactMessageRead"
      );
    },

    async deleteContactMessage(id) {
      must(await supabase.from("contact_messages").delete().eq("id", Number(id)), "deleteContactMessage");
    },

    async getSmtpRowAndProfile() {
      const [rowRes, profRes] = await Promise.all([
        supabase.from("smtp_settings").select("*").eq("id", 1).maybeSingle(),
        supabase.from("profile_settings").select("email, name").eq("id", 1).maybeSingle()
      ]);
      return {
        row: must(rowRes, "getSmtpRow"),
        profile: must(profRes, "getSmtpProfile")
      };
    },

    async saveSmtpSettings({ host, port, secure, user, pass, notify_email }) {
      const existing = must(
        await supabase.from("smtp_settings").select("pass").eq("id", 1).maybeSingle(),
        "read existing smtp"
      );
      const finalPass = typeof pass === "string" && pass.length > 0 ? pass : existing?.pass || "";
      must(
        await supabase.from("smtp_settings").upsert(
          {
            id: 1,
            host,
            port,
            secure: secure ? 1 : 0,
            user,
            pass: finalPass,
            notify_email,
            updated_at: new Date().toISOString()
          },
          { onConflict: "id" }
        ),
        "saveSmtpSettings"
      );
    },

    async updateProfile(data, { publishNow }) {
      must(
        await supabase
          .from("profile_settings")
          .update({
            name: data.name,
            title: data.title,
            tagline: data.tagline,
            bio: data.bio,
            location: data.location,
            email: data.email,
            phone: data.phone,
            availability_text: data.availability_text,
            profile_image_url: data.profile_image_url,
            resume_pdf_url: data.resume_pdf_url,
            seo_title: data.seo_title,
            seo_description: data.seo_description,
            og_image_url: data.og_image_url,
            social_links_json: JSON.stringify(data.social_links),
            highlights_json: JSON.stringify(data.highlights),
            updated_at: new Date().toISOString()
          })
          .eq("id", 1),
        "updateProfile"
      );
      return applySaveAction(publishNow);
    },

    async updateSections(sections, { publishNow }) {
      await Promise.all(
        sections.map((sec, idx) =>
          supabase
            .from("sections_config")
            .update({ label: sec.label, visible: sec.visible ? 1 : 0, sort_order: idx })
            .eq("section_key", sec.section_key)
            .then((r) => must(r, "updateSections"))
        )
      );
      return applySaveAction(publishNow);
    },

    async findProjectBySlug(slug, excludeId = null) {
      let q = supabase.from("projects").select("id").eq("slug", slug);
      if (excludeId !== null) q = q.neq("id", Number(excludeId));
      return must(await q.maybeSingle(), "findProjectBySlug");
    },

    async createProject(data, { publishNow }) {
      const now = new Date().toISOString();
      const sort_order = await nextSortOrder("projects");
      const res = await supabase
        .from("projects")
        .insert({
          slug: data.slug,
          title: data.title,
          category: data.category,
          summary: data.summary,
          description: data.description,
          tech_stack_json: JSON.stringify(data.tech_stack),
          highlights_json: JSON.stringify(data.highlights),
          thumbnail_url: data.thumbnail_url,
          gallery_json: JSON.stringify(data.gallery),
          video_url: data.video_url,
          github_url: data.github_url,
          demo_url: data.demo_url,
          badge: data.badge,
          featured: data.featured ? 1 : 0,
          status: data.status,
          sort_order,
          created_at: now,
          updated_at: now
        })
        .select("id")
        .single();
      const created = must(res, "createProject");
      const published = await applySaveAction(publishNow);
      return { id: created.id, slug: data.slug, published };
    },

    async updateProject(id, data, { publishNow }) {
      must(
        await supabase
          .from("projects")
          .update({
            slug: data.slug,
            title: data.title,
            category: data.category,
            summary: data.summary,
            description: data.description,
            tech_stack_json: JSON.stringify(data.tech_stack),
            highlights_json: JSON.stringify(data.highlights),
            thumbnail_url: data.thumbnail_url,
            gallery_json: JSON.stringify(data.gallery),
            video_url: data.video_url,
            github_url: data.github_url,
            demo_url: data.demo_url,
            badge: data.badge,
            featured: data.featured ? 1 : 0,
            status: data.status,
            updated_at: new Date().toISOString()
          })
          .eq("id", Number(id)),
        "updateProject"
      );
      return applySaveAction(publishNow);
    },

    async deleteProject(id, { publishNow }) {
      must(await supabase.from("projects").delete().eq("id", Number(id)), "deleteProject");
      return applySaveAction(publishNow);
    },

    async reorderProjects(ids, { publishNow }) {
      return reorderTable("projects", ids, publishNow);
    },

    async createSkill(data, { publishNow }) {
      const sort_order = await nextSortOrder("skills");
      const row = must(
        await supabase.from("skills").insert({ name: data.name, category: data.category, level: data.level, sort_order }).select("id").single(),
        "createSkill"
      );
      return { id: row.id, published: await applySaveAction(publishNow) };
    },
    async updateSkill(id, data, { publishNow }) {
      must(await supabase.from("skills").update({ name: data.name, category: data.category, level: data.level }).eq("id", Number(id)), "updateSkill");
      return applySaveAction(publishNow);
    },
    async deleteSkill(id, { publishNow }) {
      must(await supabase.from("skills").delete().eq("id", Number(id)), "deleteSkill");
      return applySaveAction(publishNow);
    },
    async reorderSkills(ids, { publishNow }) {
      return reorderTable("skills", ids, publishNow);
    },

    async createExperience(data, { publishNow }) {
      const sort_order = await nextSortOrder("experiences");
      const row = must(
        await supabase
          .from("experiences")
          .insert({
            role: data.role,
            company: data.company,
            location: data.location,
            period: data.period,
            highlights_json: JSON.stringify(data.highlights),
            tags_json: JSON.stringify(data.tags),
            status: data.status,
            sort_order
          })
          .select("id")
          .single(),
        "createExperience"
      );
      return { id: row.id, published: await applySaveAction(publishNow) };
    },
    async updateExperience(id, data, { publishNow }) {
      must(
        await supabase
          .from("experiences")
          .update({
            role: data.role,
            company: data.company,
            location: data.location,
            period: data.period,
            highlights_json: JSON.stringify(data.highlights),
            tags_json: JSON.stringify(data.tags),
            status: data.status
          })
          .eq("id", Number(id)),
        "updateExperience"
      );
      return applySaveAction(publishNow);
    },
    async deleteExperience(id, { publishNow }) {
      must(await supabase.from("experiences").delete().eq("id", Number(id)), "deleteExperience");
      return applySaveAction(publishNow);
    },
    async reorderExperiences(ids, { publishNow }) {
      return reorderTable("experiences", ids, publishNow);
    },

    async createEducation(data, { publishNow }) {
      const sort_order = await nextSortOrder("education");
      const row = must(
        await supabase.from("education").insert({ ...data, sort_order }).select("id").single(),
        "createEducation"
      );
      return { id: row.id, published: await applySaveAction(publishNow) };
    },
    async updateEducation(id, data, { publishNow }) {
      must(await supabase.from("education").update(data).eq("id", Number(id)), "updateEducation");
      return applySaveAction(publishNow);
    },
    async deleteEducation(id, { publishNow }) {
      must(await supabase.from("education").delete().eq("id", Number(id)), "deleteEducation");
      return applySaveAction(publishNow);
    },
    async reorderEducation(ids, { publishNow }) {
      return reorderTable("education", ids, publishNow);
    },

    async createCertification(data, { publishNow }) {
      const sort_order = await nextSortOrder("certifications");
      const row = must(
        await supabase.from("certifications").insert({ ...data, sort_order }).select("id").single(),
        "createCertification"
      );
      return { id: row.id, published: await applySaveAction(publishNow) };
    },
    async updateCertification(id, data, { publishNow }) {
      must(await supabase.from("certifications").update(data).eq("id", Number(id)), "updateCertification");
      return applySaveAction(publishNow);
    },
    async deleteCertification(id, { publishNow }) {
      must(await supabase.from("certifications").delete().eq("id", Number(id)), "deleteCertification");
      return applySaveAction(publishNow);
    },
    async reorderCertifications(ids, { publishNow }) {
      return reorderTable("certifications", ids, publishNow);
    },

    async createAchievement(data, { publishNow }) {
      const sort_order = await nextSortOrder("achievements");
      const row = must(
        await supabase.from("achievements").insert({ ...data, sort_order }).select("id").single(),
        "createAchievement"
      );
      return { id: row.id, published: await applySaveAction(publishNow) };
    },
    async updateAchievement(id, data, { publishNow }) {
      must(await supabase.from("achievements").update(data).eq("id", Number(id)), "updateAchievement");
      return applySaveAction(publishNow);
    },
    async deleteAchievement(id, { publishNow }) {
      must(await supabase.from("achievements").delete().eq("id", Number(id)), "deleteAchievement");
      return applySaveAction(publishNow);
    },
    async reorderAchievements(ids, { publishNow }) {
      return reorderTable("achievements", ids, publishNow);
    },

    async createService(data, { publishNow }) {
      const sort_order = await nextSortOrder("services");
      const row = must(
        await supabase
          .from("services")
          .insert({
            title: data.title,
            description: data.description,
            icon: data.icon,
            tags_json: JSON.stringify(data.tags),
            status: data.status,
            sort_order
          })
          .select("id")
          .single(),
        "createService"
      );
      return { id: row.id, published: await applySaveAction(publishNow) };
    },
    async updateService(id, data, { publishNow }) {
      must(
        await supabase
          .from("services")
          .update({
            title: data.title,
            description: data.description,
            icon: data.icon,
            tags_json: JSON.stringify(data.tags),
            status: data.status
          })
          .eq("id", Number(id)),
        "updateService"
      );
      return applySaveAction(publishNow);
    },
    async deleteService(id, { publishNow }) {
      must(await supabase.from("services").delete().eq("id", Number(id)), "deleteService");
      return applySaveAction(publishNow);
    },
    async reorderServices(ids, { publishNow }) {
      return reorderTable("services", ids, publishNow);
    },

    async createTestimonial(data, { publishNow }) {
      const sort_order = await nextSortOrder("testimonials");
      const row = must(
        await supabase.from("testimonials").insert({ ...data, sort_order }).select("id").single(),
        "createTestimonial"
      );
      return { id: row.id, published: await applySaveAction(publishNow) };
    },
    async updateTestimonial(id, data, { publishNow }) {
      must(await supabase.from("testimonials").update(data).eq("id", Number(id)), "updateTestimonial");
      return applySaveAction(publishNow);
    },
    async deleteTestimonial(id, { publishNow }) {
      must(await supabase.from("testimonials").delete().eq("id", Number(id)), "deleteTestimonial");
      return applySaveAction(publishNow);
    },
    async reorderTestimonials(ids, { publishNow }) {
      return reorderTable("testimonials", ids, publishNow);
    },

    async listMedia() {
      const res = await supabase.from("media_uploads").select("*").order("id", { ascending: false });
      return must(res, "listMedia");
    },

    async createSignedUpload({ filename }) {
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(filename);
      if (error) throw new Error(`createSignedUpload: ${error.message}`);
      const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(filename);
      return {
        mode: "signed",
        signedUrl: data.signedUrl,
        token: data.token,
        path: data.path,
        publicUrl: pub.publicUrl
      };
    },

    async saveUploadedBuffer({ buffer, originalName, filename, mimeType, sizeBytes, kind }) {
      const { error } = await supabase.storage
        .from(BUCKET)
        .upload(filename, buffer, { contentType: mimeType, upsert: false });
      if (error) throw new Error(`storage upload: ${error.message}`);
      const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(filename);
      return this.registerCompletedUpload({
        originalName,
        filename,
        mimeType,
        sizeBytes,
        url: pub.publicUrl,
        kind
      });
    },

    async registerCompletedUpload({ originalName, filename, mimeType, sizeBytes, url, kind }) {
      const now = new Date().toISOString();
      const row = must(
        await supabase
          .from("media_uploads")
          .insert({
            original_name: originalName,
            filename,
            mime_type: mimeType,
            size_bytes: sizeBytes,
            url,
            kind,
            created_at: now
          })
          .select("*")
          .single(),
        "registerCompletedUpload"
      );
      return row;
    },

    async deleteMediaById(id) {
      const row = must(
        await supabase.from("media_uploads").select("*").eq("id", Number(id)).maybeSingle(),
        "get media"
      );
      if (!row) return false;
      await supabase.storage.from(BUCKET).remove([row.filename]);
      must(await supabase.from("media_uploads").delete().eq("id", Number(id)), "delete media row");
      return true;
    },

    async exportBackup() {
      const [portfolio, mediaRes] = await Promise.all([
        buildPortfolioPayload({ includeDrafts: true }),
        supabase.from("media_uploads").select("*").order("id", { ascending: true })
      ]);
      return {
        version: 1,
        exported_at: new Date().toISOString(),
        portfolio,
        media: must(mediaRes, "exportBackup media")
      };
    },

    async restoreBackup(snapshotData, { publishNow }) {
      await restoreSnapshotIntoTables(snapshotData);
      await applySaveAction(publishNow);
    },

    async close() {}
  };
}

module.exports = { createSupabaseStore };
