import type { FastifyReply, FastifyRequest } from 'fastify';
import { COOKIE, usuarioDaSessao, type UsuarioSessao } from '../auth/sessao.js';
import { temPermissao, type Permissao } from '../auth/permissoes.js';

declare module 'fastify' {
  interface FastifyRequest {
    usuario?: UsuarioSessao;
    token?: string;
  }
}

/** Exige sessão válida. Preenche request.usuario. */
export async function exigirLogin(req: FastifyRequest, reply: FastifyReply) {
  const token = req.cookies[COOKIE];
  const usuario = token ? await usuarioDaSessao(token) : null;
  if (!token || !usuario) return reply.code(401).send({ erro: 'Sessão expirada. Entre novamente.' });
  req.usuario = usuario;
  req.token = token;
}

/** Exige sessão válida + permissão. Use em preHandler. */
export const exigirPermissao = (permissao: Permissao) =>
  async (req: FastifyRequest, reply: FastifyReply) => {
    const r = await exigirLogin(req, reply);
    if (r) return r;
    if (req.usuario!.trocarSenha) return reply.code(403).send({ erro: 'Troque sua senha para continuar.' });
    if (!temPermissao(req.usuario!.perfil, permissao))
      return reply.code(403).send({ erro: 'Seu perfil não tem acesso a esta ação.' });
  };

/** Admin acessa tudo; os demais, só as carteiras vinculadas. */
export const podeAcessarCarteira = (u: UsuarioSessao, carteiraId: number) =>
  u.carteiras === null || u.carteiras.includes(carteiraId);
