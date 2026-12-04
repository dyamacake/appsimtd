import { defineConfig } from 'drizzle-kit';
import path from 'node:path';

// O .env fica na raiz do projeto (E:\testes\apptd3\.env)
import { config } from 'dotenv';
config({ path: path.resolve(process.cwd(), '../.env') });

export default defineConfig({
  dialect: 'mysql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USUARIO ?? 'apptd3',
    password: process.env.DB_SENHA ?? '',
    database: process.env.DB_NOME ?? 'apptd3',
  },
});
