import type { FastifyInstance } from 'fastify';
import { and, eq, inArray, ne } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/conexao.js';
import { carteiras, PERFIS, usuarios, usuariosCarteiras, sessoes } from '../db/schema.js';
import { gerarHash, MIN_SENHA } from '../auth/senha.js';
import { registrarAuditoria } from '../auth/auditoria.js';
import { exigirPermissao } from '../plugins/autenticacao.js';
import { ehDuplicado, idParam } from './util.js';

const senhaProv = z.string().min(MIN_SENHA, `A senha provisória precisa ter ao menos ${MIN_SENHA} caracteres.`);

async function carteirasExistentes(ids: number[]) {
  if (!ids.length) return [];
  return (await db.select({ id: carteiras.id }).from(carteiras).where(inArray(carteiras.id, ids))).map((c) => c.id);
}

export async function rotasUsuarios(app: FastifyInstance) {
  const guarda = { preHandler: exigirPermissao('usuarios:gerir') };

  app.get('/usuarios', guarda, async () => {
    const lista = await db.select({
      id: usuarios.id, nome: usuarios.nome, email: usuarios.email, perfil: usuarios.perfil,
      ativo: usuarios.ativo, trocarSenha: usuarios.trocarSenha, bloqueadoAte: usuarios.bloqueadoAte,
    }).from(usuarios).orderBy(usuarios.nome);
    const vinc = await db.select().from(usuariosCarteiras);
    return lista.map((u) => ({ ...u, carteiras: vinc.filter((v) => v.usuarioId === u.id).map((v) => v.carteiraId) }));
  });

  app.post('/usuarios', guarda, async (req, reply) => {
    const c = z.object({
      nome: z.string().trim().min(2).max(120),
      email: z.string().trim().toLowerCase().regex(/^[^\s@]+@[^\s@]+$/, 'E-mail inválido.'),
      perfil: z.enum(PERFIS),
      senhaProvisoria: senhaProv,
      carteiras: z.array(z.number().int().positive()).default([]),
    }).safeParse(req.body);
    if (!c.success) return reply.code(400).send({ erro: c.error.issues[0]?.message ?? 'Dados inválidos.' });

    const cart = await carteirasExistentes(c.data.carteiras);
    try {
      const senhaHash = await gerarHash(c.data.senhaProvisoria);
      const novoId = await db.transaction(async (tx) => {
        const [r] = await tx.insert(usuarios).values({
          nome: c.data.nome, email: c.data.email, perfil: c.data.perfil, senhaHash, trocarSenha: true,
        });
        if (cart.length) await tx.insert(usuariosCarteiras).values(cart.map((carteiraId) => ({ usuarioId: r.insertId, carteiraId })));
        return r.insertId;
      });
      await registrarAuditoria({ usuarioId: req.usuario!.id, acao: 'CRIAR', entidade: 'usuarios', entidadeId: novoId,
        depois: { nome: c.data.nome, email: c.data.email, perfil: c.data.perfil, carteiras: cart } });
      return reply.code(201).send({ id: novoId });
    } catch (e) {
      if (ehDuplicado(e)) return reply.code(409).send({ erro: 'Já existe um usuário com este e-mail.' });
      throw e;
    }
  });

  app.patch('/usuarios/:id', guarda, async (req, reply) => {
    const id = idParam((req.params as { id: string }).id);
    const c = z.object({
      nome: z.string().trim().min(2).max(120).optional(),
      perfil: z.enum(PERFIS).optional(),
      ativo: z.boolean().optional(),
      carteiras: z.array(z.number().int().positive()).optional(),
      novaSenhaProvisoria: senhaProv.optional(),
      desbloquear: z.boolean().optional(),
    }).safeParse(req.body);
    if (!id || !c.success) return reply.code(400).send({ erro: c.success ? 'Usuário inválido.' : (c.error.issues[0]?.message ?? 'Dados inválidos.') });

    const [atual] = await db.select().from(usuarios).where(eq(usuarios.id, id)).limit(1);
    if (!atual) return reply.code(404).send({ erro: 'Usuário não encontrado.' });

    const eu = req.usuario!.id === id;
    if (eu && (c.data.ativo === false || (c.data.perfil && c.data.perfil !== 'admin')))
      return reply.code(400).send({ erro: 'Você não pode desativar nem rebaixar o próprio acesso de administrador.' });

    const perdeAdmin = atual.perfil === 'admin' && atual.ativo && (c.data.ativo === false || (c.data.perfil && c.data.perfil !== 'admin'));
    if (perdeAdmin) {
      const outros = await db.select({ id: usuarios.id }).from(usuarios)
        .where(and(eq(usuarios.perfil, 'admin'), eq(usuarios.ativo, true), ne(usuarios.id, id)));
      if (!outros.length) return reply.code(400).send({ erro: 'É preciso manter ao menos um administrador ativo.' });
    }

    const cart = c.data.carteiras ? await carteirasExistentes(c.data.carteiras) : null;
    const mudancas: Partial<typeof usuarios.$inferInsert> = {};
    if (c.data.nome !== undefined) mudancas.nome = c.data.nome;
    if (c.data.perfil !== undefined) mudancas.perfil = c.data.perfil;
    if (c.data.ativo !== undefined) mudancas.ativo = c.data.ativo;
    if (c.data.desbloquear) { mudancas.bloqueadoAte = null; mudancas.tentativasFalhas = 0; }
    if (c.data.novaSenhaProvisoria) { mudancas.senhaHash = await gerarHash(c.data.novaSenhaProvisoria); mudancas.trocarSenha = true; }

    await db.transaction(async (tx) => {
      if (Object.keys(mudancas).length) await tx.update(usuarios).set(mudancas).where(eq(usuarios.id, id));
      if (cart) {
        await tx.delete(usuariosCarteiras).where(eq(usuariosCarteiras.usuarioId, id));
        if (cart.length) await tx.insert(usuariosCarteiras).values(cart.map((carteiraId) => ({ usuarioId: id, carteiraId })));
      }
      if (c.data.ativo === false || c.data.novaSenhaProvisoria) await tx.delete(sessoes).where(eq(sessoes.usuarioId, id));
    });
    await registrarAuditoria({ usuarioId: req.usuario!.id, acao: 'ALTERAR', entidade: 'usuarios', entidadeId: id,
      antes: { nome: atual.nome, perfil: atual.perfil, ativo: atual.ativo },
      depois: { nome: c.data.nome, perfil: c.data.perfil, ativo: c.data.ativo, carteiras: cart ?? undefined, senhaRedefinida: !!c.data.novaSenhaProvisoria } });
    return { ok: true };
  });
}
