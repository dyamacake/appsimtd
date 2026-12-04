import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/conexao.js';
import { usuarios } from '../db/schema.js';
import { conferirSenha, gerarHash, MIN_SENHA } from '../auth/senha.js';
import {
  COOKIE, DURACAO_SESSAO_MS, criarSessao, encerrarOutrasSessoes, encerrarSessao,
} from '../auth/sessao.js';
import { PERMISSOES } from '../auth/permissoes.js';
import { registrarAuditoria } from '../auth/auditoria.js';
import { exigirLogin } from '../plugins/autenticacao.js';

const MAX_FALHAS = 5;
const BLOQUEIO_MS = 15 * 60 * 1000;
const MSG_LOGIN = 'E-mail ou senha incorretos.';

const opcoesCookie = { path: '/', httpOnly: true, sameSite: 'lax' as const, secure: false };

export async function rotasAuth(app: FastifyInstance) {
  app.post('/auth/login', async (req, reply) => {
    const corpo = z.object({ email: z.string().min(1), senha: z.string().min(1) }).safeParse(req.body);
    if (!corpo.success) return reply.code(400).send({ erro: 'Informe e-mail e senha.' });

    const email = corpo.data.email.trim().toLowerCase();
    const [u] = await db.select().from(usuarios).where(eq(usuarios.email, email)).limit(1);
    if (!u || !u.ativo) return reply.code(401).send({ erro: MSG_LOGIN });

    if (u.bloqueadoAte && u.bloqueadoAte > new Date())
      return reply.code(423).send({ erro: 'Acesso bloqueado temporariamente. Tente novamente em alguns minutos.' });

    if (!(await conferirSenha(u.senhaHash, corpo.data.senha))) {
      const falhas = u.tentativasFalhas + 1;
      await db.update(usuarios).set({
        tentativasFalhas: falhas >= MAX_FALHAS ? 0 : falhas,
        bloqueadoAte: falhas >= MAX_FALHAS ? new Date(Date.now() + BLOQUEIO_MS) : null,
      }).where(eq(usuarios.id, u.id));
      await registrarAuditoria({ usuarioId: u.id, acao: 'LOGIN_FALHOU', entidade: 'usuarios', entidadeId: u.id });
      return reply.code(401).send({ erro: MSG_LOGIN });
    }

    await db.update(usuarios).set({ tentativasFalhas: 0, bloqueadoAte: null }).where(eq(usuarios.id, u.id));
    const token = await criarSessao(u.id);
    reply.setCookie(COOKIE, token, { ...opcoesCookie, maxAge: DURACAO_SESSAO_MS / 1000 });
    await registrarAuditoria({ usuarioId: u.id, acao: 'LOGIN', entidade: 'usuarios', entidadeId: u.id });
    return { id: u.id, nome: u.nome, email: u.email, perfil: u.perfil, trocarSenha: u.trocarSenha, permissoes: PERMISSOES[u.perfil] };
  });

  app.post('/auth/logout', async (req, reply) => {
    const token = req.cookies[COOKIE];
    if (token) await encerrarSessao(token);
    reply.clearCookie(COOKIE, opcoesCookie);
    return { ok: true };
  });

  app.get('/auth/me', { preHandler: exigirLogin }, async (req) => {
    const u = req.usuario!;
    return { id: u.id, nome: u.nome, email: u.email, perfil: u.perfil, trocarSenha: u.trocarSenha, permissoes: PERMISSOES[u.perfil] };
  });

  app.post('/auth/trocar-senha', { preHandler: exigirLogin }, async (req, reply) => {
    const corpo = z.object({
      senhaAtual: z.string().min(1),
      novaSenha: z.string().min(MIN_SENHA, `A nova senha precisa ter ao menos ${MIN_SENHA} caracteres.`),
    }).safeParse(req.body);
    if (!corpo.success) return reply.code(400).send({ erro: corpo.error.issues[0]?.message ?? 'Dados inválidos.' });

    const u = req.usuario!;
    const [atual] = await db.select().from(usuarios).where(eq(usuarios.id, u.id)).limit(1);
    if (!atual || !(await conferirSenha(atual.senhaHash, corpo.data.senhaAtual)))
      return reply.code(400).send({ erro: 'A senha atual está incorreta.' });
    if (corpo.data.novaSenha === corpo.data.senhaAtual)
      return reply.code(400).send({ erro: 'A nova senha deve ser diferente da atual.' });

    await db.update(usuarios)
      .set({ senhaHash: await gerarHash(corpo.data.novaSenha), trocarSenha: false })
      .where(eq(usuarios.id, u.id));
    await encerrarOutrasSessoes(u.id, req.token!);
    await registrarAuditoria({ usuarioId: u.id, acao: 'SENHA_TROCADA', entidade: 'usuarios', entidadeId: u.id });
    return { ok: true };
  });
}
