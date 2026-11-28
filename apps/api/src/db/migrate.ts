import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import * as dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// src/db/migrate.ts (tsx) sits next to migrations/; the built dist/migrate.js finds them in ../src/db/migrations
const migrationsFolder = [path.join(__dirname, 'migrations'), path.join(__dirname, '..', 'src', 'db', 'migrations')].find(p => fs.existsSync(p)) ?? path.join(__dirname, 'migrations');

const connectionString =
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.DATABASE_URL ||
  'postgresql://propbot:propbot_password@localhost:5432/propbot_pro?sslmode=disable';

async function runMigrations() {
  const migrationClient = postgres(connectionString, { max: 1 });
  const db = drizzle(migrationClient);

  console.info('Running database migrations from:', migrationsFolder);

  try {
    await migrate(db, {
      migrationsFolder,
    });
    console.info('Migrations applied successfully!');
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  } finally {
    await migrationClient.end();
  }
}

runMigrations();
