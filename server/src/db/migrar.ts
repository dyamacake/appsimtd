import path from 'node:path';
import { migrate } from 'drizzle-orm/mysql2/migrator';
import { db, pool } from './conexao.js';

await migrate(db, { migrationsFolder: path.resolve(process.cwd(), 'drizzle') });
console.log('Migrações aplicadas.');
await pool.end();
