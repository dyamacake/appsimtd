import { db } from '../db/conexao.js';
import { auditoria } from '../db/schema.js';

export async function registrarAuditoria(e: {
  usuarioId?: number | null;
  acao: string;
  entidade: string;
  entidadeId?: string | number | null;
  antes?: unknown;
  depois?: unknown;
}) {
  await db.insert(auditoria).values({
    usuarioId: e.usuarioId ?? null,
    acao: e.acao,
    entidade: e.entidade,
    entidadeId: e.entidadeId != null ? String(e.entidadeId) : null,
    antes: e.antes ?? null,
    depois: e.depois ?? null,
  });
}
