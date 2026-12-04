import { env } from './env.js';
import { criarApp } from './app.js';
import { iniciarAgendador } from './importadores/agendador.js';

const app = await criarApp();

// Uma falha inesperada em segundo plano (ex.: importação) deve ser registrada, não derrubar a API.
process.on('unhandledRejection', (e) => app.log.error({ err: e }, 'Promessa rejeitada sem tratamento'));
process.on('uncaughtException', (e) => app.log.error({ err: e }, 'Exceção não tratada'));

// Somente 127.0.0.1: o app não fica visível para outras máquinas da rede.
await app.listen({ host: '127.0.0.1', port: env.API_PORTA });
if (env.IMPORTACAO_AUTOMATICA === 'true') iniciarAgendador(app.log);
