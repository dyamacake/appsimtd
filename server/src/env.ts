import { config } from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

// server/src/env.ts -> raiz do projeto/.env
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arquivoEnv = path.join(raiz, '.env');

if (!fs.existsSync(arquivoEnv)) {
  throw new Error(
    `Arquivo .env não encontrado em: ${arquivoEnv}\n` +
      'Crie-o copiando o modelo:  copy .env.example .env  (confira que o nome não ficou ".env.txt").',
  );
}
config({ path: arquivoEnv, quiet: true });

const esquema = z.object({
  DB_HOST: z.string().default('127.0.0.1'),
  DB_PORT: z.coerce.number().default(3306),
  DB_NOME: z.string().default('apptd3'),
  DB_USUARIO: z.string().default('apptd3'),
  DB_SENHA: z.string().min(1, 'DB_SENHA está vazia no .env. Se a senha tiver # ou $, coloque-a entre aspas.'),
  API_PORTA: z.coerce.number().default(3001),
  SEED_ADMIN_NOME: z.string().default('Administrador'),
  SEED_ADMIN_EMAIL: z.string().default('admin@local'),
  SEED_ADMIN_SENHA: z.string().optional(),
  // true = a API também serve o front-end já compilado (web/dist): usado em produção/serviço do Windows
  SERVE_WEB: z.enum(['true', 'false']).default('false'),
  // Importadores
  IMPORTACAO_AUTOMATICA: z.enum(['true', 'false']).default('true'),
  TESOURO_CSV_URL: z.string().optional(), // sobrescreve a descoberta automática do CSV
  BCB_SGS_BASE: z.string().default('https://api.bcb.gov.br'),
});

const lido = esquema.safeParse(process.env);
if (!lido.success) {
  throw new Error(
    `Configuração inválida no .env (${arquivoEnv}):\n` +
      lido.error.issues.map((i) => ` - ${i.path.join('.')}: ${i.message}`).join('\n'),
  );
}
export const env = lido.data;
