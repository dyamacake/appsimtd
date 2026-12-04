import type { FastifyInstance } from 'fastify';
import { eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/conexao.js';
import { carteiras, usuariosCarteiras } from '../db/schema.js';
import { registrarAuditoria } from '../auth/auditoria.js';
import { exigirPermissao, podeAcessarCarteira } from '../plugins/autenticacao.js';
import { ehDuplicado, idParam } from './util.js';

const corpo = z.object({
  nome: z.string().trim().min(2).max(120),
  titular: z.string().trim().max(120).nullish(),
});

export async function rotasCarteiras(app: FastifyInstance) {
  // Todos os perfis veem apenas as carteiras vinculadas a eles (admin vê todas).
  app.get('/carteiras', { preHandler: exigirPermissao('dados:ler') }, async (req) => {
    const u = req.usuario!;
    if (u.carteiras && !u.carteiras.length) return [];
    return db.select().from(carteiras)
      .where(u.carteiras ? inArray(carteiras.id, u.carteiras) : undefined).orderBy(carteiras.nome);
  });

  app.post('/carteiras', { preHandler: exigirPermissao('carteiras:gerir') }, async (req, reply) => {
    const c = corpo.safeParse(req.body);
    if (!c.success) return reply.code(400).send({ erro: 'Informe o nome da carteira (mínimo 2 caracteres).' });
    const u = req.usuario!;
    try {
      const id = await db.transaction(async (tx) => {
        const [r] = await tx.insert(carteiras).values({ nome: c.data.nome, titular: c.data.titular ?? null });
        // Quem cria (não admin) passa a ter acesso à carteira criada.
        if (u.carteiras !== null) await tx.insert(usuariosCarteiras).values({ usuarioId: u.id, carteiraId: r.insertId });
        return r.insertId;
      });
      await registrarAuditoria({ usuarioId: u.id, acao: 'CRIAR', entidade: 'carteiras', entidadeId: id, depois: c.data });
      return reply.code(201).send({ id });
    } catch (e) {
      if (ehDuplicado(e)) return reply.code(409).send({ erro: 'Já existe uma carteira com este nome.' });
      throw e;
    }
  });

  app.patch('/carteiras/:id', { preHandler: exigirPermissao('carteiras:gerir') }, async (req, reply) => {
    const id = idParam((req.params as { id: string }).id);
    const c = corpo.partial().extend({ ativa: z.boolean().optional() }).safeParse(req.body);
    if (!id || !c.success) return reply.code(400).send({ erro: 'Dados inválidos.' });
    if (!podeAcessarCarteira(req.usuario!, id)) return reply.code(404).send({ erro: 'Carteira não encontrada.' });
    const [antes] = await db.select().from(carteiras).where(eq(carteiras.id, id)).limit(1);
    if (!antes) return reply.code(404).send({ erro: 'Carteira não encontrada.' });
    try {
      await db.update(carteiras).set({
        ...(c.data.nome !== undefined && { nome: c.data.nome }),
        ...(c.data.titular !== undefined && { titular: c.data.titular ?? null }),
        ...(c.data.ativa !== undefined && { ativa: c.data.ativa }),
      }).where(eq(carteiras.id, id));
    } catch (e) {
      if (ehDuplicado(e)) return reply.code(409).send({ erro: 'Já existe uma carteira com este nome.' });
      throw e;
    }
    await registrarAuditoria({ usuarioId: req.usuario!.id, acao: 'ALTERAR', entidade: 'carteiras', entidadeId: id,
      antes: { nome: antes.nome, titular: antes.titular, ativa: antes.ativa }, depois: c.data });
    return { ok: true };
  });
}
