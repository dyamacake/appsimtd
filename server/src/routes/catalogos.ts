import type { FastifyInstance } from 'fastify';
import { eq, gte, inArray, max, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/conexao.js';
import { corretoras, precosTd, titulos } from '../db/schema.js';
import { registrarAuditoria } from '../auth/auditoria.js';
import { exigirPermissao } from '../plugins/autenticacao.js';
import { ehDuplicado, idParam } from './util.js';

export async function rotasCatalogos(app: FastifyInstance) {
  const ler = { preHandler: exigirPermissao('dados:ler') };
  const gerir = { preHandler: exigirPermissao('catalogo:gerir') };

  app.get('/corretoras', ler, async () => db.select().from(corretoras).orderBy(corretoras.nome));

  app.post('/corretoras', gerir, async (req, reply) => {
    const c = z.object({ nome: z.string().trim().min(2).max(120) }).safeParse(req.body);
    if (!c.success) return reply.code(400).send({ erro: 'Informe o nome da corretora (mínimo 2 caracteres).' });
    try {
      const [r] = await db.insert(corretoras).values({ nome: c.data.nome });
      await registrarAuditoria({ usuarioId: req.usuario!.id, acao: 'CRIAR', entidade: 'corretoras', entidadeId: r.insertId, depois: c.data });
      return reply.code(201).send({ id: r.insertId });
    } catch (e) {
      if (ehDuplicado(e)) return reply.code(409).send({ erro: 'Já existe uma corretora com este nome.' });
      throw e;
    }
  });

  app.patch('/corretoras/:id', gerir, async (req, reply) => {
    const id = idParam((req.params as { id: string }).id);
    const c = z.object({ nome: z.string().trim().min(2).max(120).optional(), ativa: z.boolean().optional() }).safeParse(req.body);
    if (!id || !c.success) return reply.code(400).send({ erro: 'Dados inválidos.' });
    const [antes] = await db.select().from(corretoras).where(eq(corretoras.id, id)).limit(1);
    if (!antes) return reply.code(404).send({ erro: 'Corretora não encontrada.' });
    try { await db.update(corretoras).set(c.data).where(eq(corretoras.id, id)); }
    catch (e) {
      if (ehDuplicado(e)) return reply.code(409).send({ erro: 'Já existe uma corretora com este nome.' });
      throw e;
    }
    await registrarAuditoria({ usuarioId: req.usuario!.id, acao: 'ALTERAR', entidade: 'corretoras', entidadeId: id,
      antes: { nome: antes.nome, ativa: antes.ativa }, depois: c.data });
    return { ok: true };
  });

  /** Catálogo (somente leitura: vem do importador) com o último preço/taxa de cada título. */
  app.get('/titulos', ler, async (req) => {
    const { todos } = z.object({ todos: z.enum(['true', 'false']).default('false') }).parse(req.query);
    return listarTitulos(todos === 'true');
  });
}

/** Catálogo com o último preço de cada título. Usa o construtor do Drizzle (sem SQL manual) para funcionar igual em MySQL e MariaDB. */
export async function listarTitulos(todos: boolean) {
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const ts = await db.select().from(titulos)
    .where(todos ? undefined : gte(titulos.vencimento, hoje))
    .orderBy(titulos.indexador, titulos.vencimento);
  if (!ts.length) return [];

  const ultimos = await db.select({ tituloId: precosTd.tituloId, mx: max(precosTd.dataBase) })
    .from(precosTd).where(inArray(precosTd.tituloId, ts.map((t) => t.id))).groupBy(precosTd.tituloId);
  const pares = ultimos.filter((u): u is { tituloId: number; mx: string } => !!u.mx);
  const precos = pares.length
    ? await db.select().from(precosTd).where(
        sql`(${precosTd.tituloId}, ${precosTd.dataBase}) in (${sql.join(pares.map((p) => sql`(${p.tituloId}, ${p.mx})`), sql`, `)})`)
    : [];
  const porTitulo = new Map(precos.map((p) => [p.tituloId, p]));

  return ts.map((t) => {
    const p = porTitulo.get(t.id);
    return {
      id: t.id, nomeTesouro: t.nomeTesouro, indexador: t.indexador, pagaJurosSemestrais: t.pagaJurosSemestrais,
      vencimento: t.vencimento, dataBase: p?.dataBase ?? null,
      taxaCompra: p?.taxaCompra ?? null, puCompra: p?.puCompra ?? null, taxaVenda: p?.taxaVenda ?? null, puVenda: p?.puVenda ?? null,
    };
  });
}
