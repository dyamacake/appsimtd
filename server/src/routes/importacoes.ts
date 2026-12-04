import type { FastifyInstance } from 'fastify';
import { desc, max } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/conexao.js';
import { importacoes, precosTd, selicDiaria } from '../db/schema.js';
import { exigirPermissao } from '../plugins/autenticacao.js';
import { importacaoEmAndamento, iniciarImportacao } from '../importadores/executar.js';

export async function rotasImportacoes(app: FastifyInstance) {
  app.get('/importacoes', { preHandler: exigirPermissao('dados:ler') }, async () => {
    const [p] = await db.select({ d: max(precosTd.dataBase) }).from(precosTd);
    const [s] = await db.select({ d: max(selicDiaria.data) }).from(selicDiaria);
    const ultimas = await db.select().from(importacoes).orderBy(desc(importacoes.id)).limit(10);
    return { emAndamento: importacaoEmAndamento(), ultimaDataPrecos: p?.d ?? null, ultimaDataSelic: s?.d ?? null, ultimas };
  });

  app.post('/importacoes/executar', { preHandler: exigirPermissao('importacao:executar') }, async (req, reply) => {
    const c = z.object({
      fonte: z.enum(['tesouro', 'selic', 'tudo']).default('tudo'),
      completo: z.boolean().default(false),
    }).safeParse(req.body ?? {});
    if (!c.success) return reply.code(400).send({ erro: 'Parâmetros inválidos.' });
    const fontes = c.data.fonte === 'tudo' ? (['tesouro', 'selic'] as const) : ([c.data.fonte] as const);
    const exec = await iniciarImportacao([...fontes], { completo: c.data.completo, origem: 'manual', usuarioId: req.usuario!.id });
    if (!exec) return reply.code(409).send({ erro: 'Já existe uma importação em andamento. Aguarde terminar.' });
    return reply.code(202).send({ ids: exec.ids });
  });
}
