"use strict";

const path = require("node:path");
const { createSupabaseStore } = require("./supabaseStore");

function createStore({ rootDir }) {
  const supabaseUrl = (process.env.SUPABASE_URL || "").trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (supabaseUrl && serviceRoleKey) {
    return createSupabaseStore({ supabaseUrl, serviceRoleKey });
  }

  // Lazy-require sqliteStore so Vercel environments without node:sqlite (if older Node) never load it when Supabase is configured.
  const { createSqliteStore } = require("./sqliteStore");
  return createSqliteStore({
    dbPath: path.join(rootDir, "data", "portfolio.db"),
    uploadsDir: path.join(rootDir, "uploads")
  });
}

module.exports = { createStore };
