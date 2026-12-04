import { sql } from 'drizzle-orm';
import { listarTitulos } from '../routes/catalogos.js';
import { db, pool } from './conexao.js';

// uso: npm run db:diagnostico   (mostra o erro real, com a causa, quando algo falha)
const passo = async (nome: string, fn: () => Promise<unknown>) => {
  try { console.log(`OK    ${nome}:`, await fn()); }
  catch (e) {
    const x = e as { message?: string; cause?: { message?: string; code?: string; sqlMessage?: string } };
    console.log(`ERRO  ${nome}:\n      ${x.message}\n      causa: ${x.cause?.code ?? ''} ${x.cause?.sqlMessage ?? x.cause?.message ?? ''}`);
  }
};
const um = async (q: ReturnType<typeof sql>) => ((await db.execute(q))[0] as unknown as Record<string, unknown>[])[0];

await passo('versão do banco', async () => (await um(sql`select version() as v`))?.v);
await passo('modo SQL', async () => (await um(sql`select @@sql_mode as m`))?.m);
await passo('contagens', async () => um(sql`select (select count(*) from titulos) as titulos, (select count(*) from precos_td) as precos, (select count(*) from selic_diaria) as selic`));
await passo('títulos vigentes (consulta da tela)', async () => `${(await listarTitulos(false)).length} linhas`);
await passo('títulos (todos)', async () => `${(await listarTitulos(true)).length} linhas`);
await passo('última importação', async () => um(sql`select fonte, status, left(mensagem, 200) as mensagem from importacoes order by id desc limit 1`));
await pool.end();
