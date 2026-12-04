import { pool } from '../db/conexao.js';
import { iniciarImportacao, type Fonte } from './executar.js';

// uso: npm run importar -- [tesouro|selic|tudo] [--completo]
const args = process.argv.slice(2);
const alvo = args.find((a) => !a.startsWith('--')) ?? 'tudo';
const completo = args.includes('--completo');
const fontes: Fonte[] = alvo === 'tudo' ? ['tesouro', 'selic'] : alvo === 'tesouro' || alvo === 'selic' ? [alvo] : [];
if (!fontes.length) { console.error('Use: npm run importar -- [tesouro|selic|tudo] [--completo]'); process.exit(1); }

const exec = await iniciarImportacao(fontes, { completo, origem: 'cli' });
await exec?.concluida;
const { db } = await import('../db/conexao.js');
const { importacoes } = await import('../db/schema.js');
const { inArray } = await import('drizzle-orm');
for (const l of await db.select().from(importacoes).where(inArray(importacoes.id, exec?.ids ?? [0])))
  console.log(`[${l.status}] ${l.fonte}: ${l.mensagem}`);
await pool.end();
