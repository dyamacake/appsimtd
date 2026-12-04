import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { exigirPermissao } from '../plugins/autenticacao.js';
import { gerarExcel } from '../relatorios/excel.js';
import { gerarPdf } from '../relatorios/pdf.js';
import { montarRelatorio } from '../relatorios/dados.js';
import { erro, hojeSP } from './comum.js';

export async function rotasRelatorios(app: FastifyInstance) {
  app.get('/relatorios/:tipo', { preHandler: exigirPermissao('dados:ler') }, async (req, reply) => {
    const p = z.object({ tipo: z.enum(['posicoes', 'aplicacoes', 'resgates', 'juros', 'completo']) }).safeParse(req.params);
    const q = z.object({
      formato: z.enum(['xlsx', 'pdf']).default('xlsx'),
      carteiraId: z.coerce.number().int().positive().optional(),
      corretoraId: z.coerce.number().int().positive().optional(),
      base: z.enum(['resgate', 'base']).default('resgate'),
    }).safeParse(req.query);
    if (!p.success || !q.success) return erro(reply, 400, 'Relatório ou formato inválido.');

    const rel = await montarRelatorio(req.usuario!, p.data.tipo, { carteiraId: q.data.carteiraId, corretoraId: q.data.corretoraId, base: q.data.base });
    const buf = q.data.formato === 'xlsx' ? await gerarExcel(rel) : await gerarPdf(rel);
    const mime = q.data.formato === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf';
    return reply
      .header('Content-Type', mime)
      .header('Content-Disposition', `attachment; filename="apptd3-${p.data.tipo}-${hojeSP()}.${q.data.formato}"`)
      .send(buf);
  });
}
