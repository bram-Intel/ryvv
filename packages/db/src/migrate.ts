import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, "../migrations");

/**
 * Deterministic, transactional SQL migration runner tracked in `_ryvv_migrations`.
 */
export async function runMigrations(databaseUrl: string): Promise<string[]> {
  const sql = postgres(databaseUrl, { max: 1 });
  const appliedNow: string[] = [];

  try {
    await sql`
      CREATE TABLE IF NOT EXISTS _ryvv_migrations (
        name VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;

    const existingRows = await sql<{ name: string }[]>`
      SELECT name FROM _ryvv_migrations ORDER BY name ASC
    `;
    const applied = new Set(existingRows.map((row) => row.name));

    const files = (await readdir(MIGRATIONS_DIR))
      .filter((f) => f.endsWith(".sql"))
      .sort((a, b) => a.localeCompare(b));

    for (const file of files) {
      if (applied.has(file)) continue;
      const fullPath = path.join(MIGRATIONS_DIR, file);
      const content = await readFile(fullPath, "utf8");

      await sql.begin(async (tx) => {
        await tx.unsafe(content);
        await tx`INSERT INTO _ryvv_migrations (name) VALUES (${file})`;
      });
      appliedNow.push(file);
    }

    return appliedNow;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const url =
    process.env.DATABASE_URL ?? "postgresql://ryvv:ryvv_dev_password@localhost:5432/ryvv_dev";
  runMigrations(url)
    .then((applied) => {
      console.log(
        applied.length > 0
          ? `Applied migrations: ${applied.join(", ")}`
          : "Database schema is already up to date."
      );
      process.exit(0);
    })
    .catch((err) => {
      console.error("Migration failed:", err);
      process.exit(1);
    });
}
