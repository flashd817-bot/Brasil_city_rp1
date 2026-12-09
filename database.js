import Database from 'better-sqlite3';
import fs from 'node:fs';

fs.mkdirSync('./data', { recursive: true });
const db = new Database('./data/brasil-city.sqlite');
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS players (
  group_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  cash INTEGER NOT NULL DEFAULT 500,
  bank INTEGER NOT NULL DEFAULT 5000,
  btc REAL NOT NULL DEFAULT 0,
  farm INTEGER NOT NULL DEFAULT 0,
  animals INTEGER NOT NULL DEFAULT 0,
  miners INTEGER NOT NULL DEFAULT 0,
  level INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  last_daily INTEGER NOT NULL DEFAULT 0,
  last_work INTEGER NOT NULL DEFAULT 0,
  last_rob INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (group_id, user_id)
);

CREATE TABLE IF NOT EXISTS crops (
  group_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  crop TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  ready_at INTEGER NOT NULL,
  PRIMARY KEY (group_id, user_id, crop)
);

CREATE TABLE IF NOT EXISTS inventory (
  group_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  item TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (group_id, user_id, item)
);

CREATE TABLE IF NOT EXISTS miners (
  group_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  running INTEGER NOT NULL DEFAULT 0,
  last_update INTEGER NOT NULL,
  PRIMARY KEY (group_id, user_id, kind)
);
`);

export default db;