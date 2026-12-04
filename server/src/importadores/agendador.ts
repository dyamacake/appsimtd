import { and, desc, eq } from 'drizzle-orm';
import cron from 'node-cron';
import { db } from '../db/conexao.js';
import { importacoes } from '../db/schema.js';
import { iniciarImportacao } from './executar.js';

const rodar = (origem: 'agendada') => iniciarImportacao(['tesouro', 'selic'], { completo: false, origem });

/** Dias úteis 09:00 (Selic do dia anterior) e 19:30 (preços do Tesouro). Idempotente. */
export function iniciarAgendador(log: { info: (m: string) => void; error: (m: string) => void }) {
  cron.schedule('0 9 * * 1-5', () => void rodar('agendada').catch((e) => log.error(String(e))), { timezone: 'America/Sao_Paulo' });
  cron.schedule('30 19 * * 1-5', () => void rodar('agendada').catch((e) => log.error(String(e))), { timezone: 'America/Sao_Paulo' });

  // Notebook pode ter ficado desligado: ao iniciar, atualiza se a última importação OK tem mais de 12 h.
  void (async () => {
    const [u] = await db.select().from(importacoes).where(eq(importacoes.status, 'OK')).orderBy(desc(importacoes.iniciadaEm)).limit(1);
    if (!u || Date.now() - u.iniciadaEm.getTime() > 12 * 3600_000) {
      log.info('Atualização automática ao iniciar.');
      await rodar('agendada');
    }
  })().catch((e) => log.error(String(e)));
}
