import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from './env.js';
import Fastify from 'fastify';
import { sql } from 'drizzle-orm';
import { db } from './db/conexao.js';
import { rotasAuth } from './routes/auth.js';
import { rotasCarteiras } from './routes/carteiras.js';
import { rotasCatalogos } from './routes/catalogos.js';
import { rotasCupons } from './routes/cupons.js';
import { rotasExtrato } from './routes/extrato.js';
import { rotasPainel } from './routes/painel.js';
import { rotasRelatorios } from './routes/relatorios.js';
import { rotasImportacoes } from './routes/importacoes.js';
import { rotasLancamentos } from './routes/lancamentos.js';
import { rotasUsuarios } from './routes/usuarios.js';

export async function criarApp() {
  const app = Fastify({ logger: { level: 'info' } });
  await app.register(cookie);
  await app.register(multipart, { limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

  // Erros inesperados: detalhe completo no terminal da API, mensagem amigável para a tela.
  app.setErrorHandler((err: Error & { statusCode?: number }, req, reply) => {
    const status = err.statusCode ?? 500;
    if (status >= 500) {
      req.log.error({ err, cause: (err as { cause?: unknown }).cause }, `Erro em ${req.method} ${req.url}`);
      const c = (err as { cause?: { code?: string; sqlMessage?: string; message?: string } }).cause;
      const detalhe = [c?.code, c?.sqlMessage ?? c?.message ?? err.message].filter(Boolean).join(' — ');
      return reply.code(500).send({ erro: `Erro interno do servidor: ${detalhe}`.slice(0, 400) });
    }
    return reply.code(status).send({ erro: err.message });
  });

  app.register(
    async (api) => {
      api.get('/saude', async () => {
        await db.execute(sql`select 1`);
        return { ok: true, banco: 'ok' };
      });
      await api.register(rotasAuth);
      await api.register(rotasUsuarios);
      await api.register(rotasCarteiras);
      await api.register(rotasCatalogos);
      await api.register(rotasImportacoes);
      await api.register(rotasLancamentos);
      await api.register(rotasCupons);
      await api.register(rotasPainel);
      await api.register(rotasRelatorios);
      await api.register(rotasExtrato);
    },
    { prefix: '/api' },
  );

  // Produção: a mesma porta serve a API e as telas (web/dist), sem precisar do Vite.
  if (env.SERVE_WEB === 'true') {
    const pastaWeb = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');
    if (!fs.existsSync(path.join(pastaWeb, 'index.html'))) {
      app.log.warn(`SERVE_WEB=true, mas ${pastaWeb} não existe. Rode: npm run build`);
    } else {
      await app.register(fastifyStatic, { root: pastaWeb });
      app.setNotFoundHandler((req, reply) =>
        req.url.startsWith('/api') ? reply.code(404).send({ erro: 'Rota não encontrada.' }) : reply.sendFile('index.html'));
    }
  }

  return app;
}
