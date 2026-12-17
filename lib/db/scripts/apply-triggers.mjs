// Aplica as migrations que criam triggers. `drizzle-kit push` monta tabelas e
// enums a partir do schema, mas não cria trigger: todo banco montado por push
// (CI, teste local) precisa rodar isto em seguida. Os arquivos são idempotentes.
//
//   DATABASE_URL=postgresql://... node lib/db/scripts/apply-triggers.mjs
//
// Migration nova que cria ou altera trigger entra nesta lista, em ordem.
import { readFile } from "node:fs/promises";
import pg from "pg";

const FILES = ["0042_activation_and_unfolding.sql", "0043_activation_clear_due.sql"];

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL não definida");

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  for (const file of FILES) {
    await client.query(await readFile(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
    console.log(`aplicada: ${file}`);
  }
} finally {
  await client.end();
}
