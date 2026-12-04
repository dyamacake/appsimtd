import { eq } from 'drizzle-orm';
import { db } from '../db/conexao.js';
import { importacoes } from '../db/schema.js';
import { importarSelic } from './selic.js';
import { importarTesouro } from './tesouro.js';

export type Fonte = 'tesouro' | 'selic';
export type Origem = 'manual' | 'agendada' | 'cli';

let emExecucao = false; // um importador por vez
export const importacaoEmAndamento = () => emExecucao;

/** Cria o registro e roda em segundo plano. Devolve o id, ou null se já há importação em curso. */
export async function iniciarImportacao(fontes: Fonte[], opc: { completo: boolean; origem: Origem; usuarioId?: number }) {
  if (emExecucao) return null;
  emExecucao = true;
  const ids: number[] = [];
  try {
    for (const fonte of fontes) {
      const [r] = await db.insert(importacoes).values({
        fonte, completa: opc.completo, origem: opc.origem, iniciadaPor: opc.usuarioId ?? null,
      });
      ids.push(r.insertId);
    }
  } catch (e) { emExecucao = false; throw e; }

  const trabalho = (async () => {
    for (const [i, fonte] of fontes.entries()) {
      const id = ids[i]!;
      try {
        const r = fonte === 'tesouro' ? await importarTesouro(opc.completo) : await importarSelic(opc.completo);
        await db.update(importacoes).set({ status: 'OK', registros: r.registros, mensagem: r.mensagem.slice(0, 500), concluidaEm: new Date() }).where(eq(importacoes.id, id));
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.error(`[importação ${fonte}] falhou:`, e);
        try {
          await db.update(importacoes).set({ status: 'ERRO', mensagem: msg.slice(0, 500), concluidaEm: new Date() }).where(eq(importacoes.id, id));
        } catch (e2) { console.error('[importação] não foi possível registrar o erro:', e2); }
      }
    }
  })().catch((e) => console.error('[importação] falha inesperada:', e)).finally(() => { emExecucao = false; });

  return { ids, concluida: trabalho };
}
