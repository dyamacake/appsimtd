import type { FastifyReply } from 'fastify';
import { eq, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/conexao.js';
import { carteiras, corretoras, titulos } from '../db/schema.js';
import type { UsuarioSessao } from '../auth/sessao.js';
import { podeAcessarCarteira } from '../plugins/autenticacao.js';

export const hojeSP = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

export const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida.');
export const dec = (casas: number, msg: string, permiteZero = false) =>
  z.union([z.string(), z.number()]).transform((v) => String(v).trim())
    .refine((v) => new RegExp(`^\\d{1,14}(\\.\\d{1,${casas}})?$`).test(v) && (permiteZero || Number(v) > 0), msg);
export const id = z.number().int().positive();


/** Filtro SQL "carteira acessível ao usuário". null = sem restrição (admin). */
export function filtroCarteiras(u: UsuarioSessao, coluna: SQL): SQL | null {
  if (u.carteiras === null) return null;
  if (!u.carteiras.length) return sql`1 = 0`;
  return sql`${coluna} in (${sql.join(u.carteiras.map((c) => sql`${c}`), sql`, `)})`;
}
export const linhas = <T>(r: unknown) => (r as [T[]])[0];
export const erro = (reply: FastifyReply, status: number, msg: string) => reply.code(status).send({ erro: msg });

export async function validarContexto(c: { carteiraId: number; corretoraId: number; tituloId: number }, u: UsuarioSessao) {
  if (!podeAcessarCarteira(u, c.carteiraId)) return 'Carteira não encontrada.';
  const [[cart], [cor], [tit]] = await Promise.all([
    db.select().from(carteiras).where(eq(carteiras.id, c.carteiraId)).limit(1),
    db.select().from(corretoras).where(eq(corretoras.id, c.corretoraId)).limit(1),
    db.select().from(titulos).where(eq(titulos.id, c.tituloId)).limit(1),
  ]);
  if (!cart) return 'Carteira não encontrada.';
  if (!cart.ativa) return 'A carteira está inativa.';
  if (!cor) return 'Corretora não encontrada.';
  if (!cor.ativa) return 'A corretora está inativa.';
  if (!tit) return 'Título não encontrado.';
  return null;
}

