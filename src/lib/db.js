const path = require('path');
const Database = require('better-sqlite3');
const fs = require('fs');

const dbPath = path.join(__dirname, '../../data.sqlite');
let db;

function ensureDb() {
  if (db) return db;
  const firstInit = !fs.existsSync(dbPath);
  db = new Database(dbPath);
  db.pragma('journal_mode = WAL');

  db.exec(`
    CREATE TABLE IF NOT EXISTS confessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      author_id TEXT,
      text TEXT NOT NULL,
      anonymous INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'pending',
      log_message_id TEXT,
      published_message_id TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS votes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      confession_id INTEGER NOT NULL,
      user_id TEXT NOT NULL,
      value INTEGER NOT NULL CHECK(value IN (1, -1)),
      UNIQUE(confession_id, user_id)
    );
  `);

  return db;
}

function createConfession(payload) {
  const now = Date.now();
  const data = {
    text: payload.text,
    anonymous: payload.anonymous ? 1 : 0,
    author_id: payload.author_id || null,
    guild_id: payload.guild_id || payload.guildId,
    category: payload.category || null,
    created_at: now
  };
  if (!data.guild_id) throw new Error('createConfession: guild_id eksik');

  try { db.prepare("ALTER TABLE confessions ADD COLUMN category TEXT").run(); } catch {}

  const stmt = db.prepare(`
    INSERT INTO confessions (text, anonymous, author_id, guild_id, category, status, created_at)
    VALUES (@text, @anonymous, @author_id, @guild_id, @category, 'pending', @created_at)
  `);
  const info = stmt.run(data);
  return { id: info.lastInsertRowid, ...payload, status: 'pending', created_at: now };
}

function setConfessionLogMessage(id, logMessageId) {
  db.prepare(`UPDATE confessions SET log_message_id = ? WHERE id = ?`).run(logMessageId, id);
}

function approveConfession(id, publishedMessageId) {
  db.prepare(`UPDATE confessions SET status = 'approved', published_message_id = ? WHERE id = ?`).run(publishedMessageId, id);
}

function rejectConfession(id) {
  db.prepare(`UPDATE confessions SET status = 'rejected' WHERE id = ?`).run(id);
}

function getConfessionByLogMessage(guildId, logMessageId) {
  return db.prepare(`SELECT * FROM confessions WHERE guild_id = ? AND log_message_id = ?`).get(guildId, logMessageId);
}

function getConfessionById(id) {
  return db.prepare(`SELECT * FROM confessions WHERE id = ?`).get(id);
}

function upsertVote(confessionId, userId, value) {
  const insert = db.prepare(`INSERT OR REPLACE INTO votes (confession_id, user_id, value) VALUES (?, ?, ?)`);
  insert.run(confessionId, userId, value);
}

function getVoteSummary(confessionId) {
  const rows = db.prepare(`SELECT value, COUNT(*) as c FROM votes WHERE confession_id = ? GROUP BY value`).all(confessionId);
  let up = 0, down = 0;
  for (const r of rows) {
    if (r.value === 1) up = r.c;
    if (r.value === -1) down = r.c;
  }
  return { up, down };
}

function ensureColumns() {
  try { db.prepare("ALTER TABLE confessions ADD COLUMN public_message_id TEXT").run(); } catch {}
  try { db.prepare("ALTER TABLE confessions ADD COLUMN thread_id TEXT").run(); } catch {}
}
ensureColumns();

function setConfessionThread(confessionId, threadId) {
  ensureColumns();
  const stmt = db.prepare("UPDATE confessions SET thread_id = ? WHERE id = ?");
  stmt.run(threadId, confessionId);
  return true;
}

module.exports = {
  ensureDb,
  createConfession,
  setConfessionLogMessage,
  approveConfession,
  rejectConfession,
  getConfessionByLogMessage,
  getConfessionById,
  upsertVote,
  getVoteSummary,
  setConfessionThread
};
