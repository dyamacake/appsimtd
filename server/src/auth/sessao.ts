import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, ne } from 'drizzle-orm';
import { db } from '../db/conexao.js';
import { sessoes, usuarios, usuariosCarteiras, type Perfil } from '../db/schema.js';

export const COOKIE = 'apptd3_sid';
export const DURACAO_SESSAO_MS = 8 * 60 * 60 * 1000; // 8 horas

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export type UsuarioSessao = {
  id: number;
  nome: string;
  email: string;
  perfil: Perfil;
  trocarSenha: boolean;
  /** null = todas as carteiras (admin) */
  carteiras: number[] | null;
};

export async function criarSessao(usuarioId: number) {
  const token = randomBytes(32).toString('base64url');
  await db.insert(sessoes).values({
    id: sha256(token),
    usuarioId,
    expiraEm: new Date(Date.now() + DURACAO_SESSAO_MS),
  });
  return token;
}

export async function usuarioDaSessao(token: string): Promise<UsuarioSessao | null> {
  const [linha] = await db
    .select({
      id: usuarios.id, nome: usuarios.nome, email: usuarios.email,
      perfil: usuarios.perfil, trocarSenha: usuarios.trocarSenha,
    })
    .from(sessoes)
    .innerJoin(usuarios, eq(usuarios.id, sessoes.usuarioId))
    .where(and(eq(sessoes.id, sha256(token)), gt(sessoes.expiraEm, new Date()), eq(usuarios.ativo, true)))
    .limit(1);
  if (!linha) return null;

  let carteiras: number[] | null = null;
  if (linha.perfil !== 'admin') {
    const vinculos = await db
      .select({ id: usuariosCarteiras.carteiraId })
      .from(usuariosCarteiras)
      .where(eq(usuariosCarteiras.usuarioId, linha.id));
    carteiras = vinculos.map((v) => v.id);
  }
  return { ...linha, carteiras };
}

export const encerrarSessao = (token: string) =>
  db.delete(sessoes).where(eq(sessoes.id, sha256(token)));

export const encerrarOutrasSessoes = (usuarioId: number, tokenAtual: string) =>
  db.delete(sessoes).where(and(eq(sessoes.usuarioId, usuarioId), ne(sessoes.id, sha256(tokenAtual))));
