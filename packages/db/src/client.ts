import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema/index.js";

export type RyvvDatabase = PostgresJsDatabase<typeof schema>;

export interface DbConnection {
  db: RyvvDatabase;
  sql: postgres.Sql;
  close: () => Promise<void>;
}

export function createDbConnection(
  databaseUrl: string,
  options?: { maxConnections?: number }
): DbConnection {
  const client = postgres(databaseUrl, {
    max: options?.maxConnections ?? 10,
    idle_timeout: 20,
    connect_timeout: 10
  });

  const db = drizzle(client, { schema });

  return {
    db,
    sql: client,
    close: async () => {
      await client.end({ timeout: 5 });
    }
  };
}
