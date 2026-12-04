import { sql } from 'drizzle-orm';
import {
  bigint, boolean, date, datetime, decimal, index, int, json,
  mysqlEnum, mysqlTable, primaryKey, uniqueIndex, varchar,
} from 'drizzle-orm/mysql-core';

/*
 * Convenções
 *  - Valores em R$: DECIMAL(18,2). PU e quantidade: DECIMAL(18,8). Taxas: DECIMAL(9,4).
 *  - Drizzle devolve DECIMAL como string: calcule sempre com decimal.js, nunca com number.
 *  - Datas de negócio (aplicação, resgate, base de preço) são DATE ('YYYY-MM-DD').
 *  - Lançamentos nunca são apagados: são CANCELADOS (status) e ficam na auditoria.
 */

export const PERFIS = ['admin', 'gestor', 'operador', 'consulta'] as const;
export type Perfil = (typeof PERFIS)[number];

const id = () => bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey();
const fk = (nome: string) => bigint(nome, { mode: 'number', unsigned: true });
const criadoEm = () => datetime('criado_em', { mode: 'date' }).notNull().default(sql`CURRENT_TIMESTAMP`);
const atualizadoEm = () =>
  datetime('atualizado_em', { mode: 'date' }).notNull().default(sql`CURRENT_TIMESTAMP`).$onUpdate(() => new Date());

// ───────────────────────── Acesso ─────────────────────────

export const usuarios = mysqlTable('usuarios', {
  id: id(),
  nome: varchar('nome', { length: 120 }).notNull(),
  email: varchar('email', { length: 190 }).notNull(),
  senhaHash: varchar('senha_hash', { length: 255 }).notNull(),
  perfil: mysqlEnum('perfil', PERFIS).notNull(),
  ativo: boolean('ativo').notNull().default(true),
  trocarSenha: boolean('trocar_senha').notNull().default(true),
  tentativasFalhas: int('tentativas_falhas').notNull().default(0),
  bloqueadoAte: datetime('bloqueado_ate', { mode: 'date' }),
  criadoEm: criadoEm(),
  atualizadoEm: atualizadoEm(),
}, (t) => [uniqueIndex('uq_usuarios_email').on(t.email)]);

/** id = SHA-256 do token do cookie (o token em si nunca é gravado). */
export const sessoes = mysqlTable('sessoes', {
  id: varchar('id', { length: 64 }).primaryKey(),
  usuarioId: fk('usuario_id').notNull().references(() => usuarios.id),
  expiraEm: datetime('expira_em', { mode: 'date' }).notNull(),
  criadoEm: criadoEm(),
}, (t) => [index('ix_sessoes_usuario').on(t.usuarioId)]);

// ───────────────────────── Carteiras ─────────────────────────

/** Uma carteira por pessoa (titular). Admin vê todas; os demais só as vinculadas. */
export const carteiras = mysqlTable('carteiras', {
  id: id(),
  nome: varchar('nome', { length: 120 }).notNull(),
  titular: varchar('titular', { length: 120 }),
  ativa: boolean('ativa').notNull().default(true),
  criadoEm: criadoEm(),
}, (t) => [uniqueIndex('uq_carteiras_nome').on(t.nome)]);

export const usuariosCarteiras = mysqlTable('usuarios_carteiras', {
  usuarioId: fk('usuario_id').notNull().references(() => usuarios.id),
  carteiraId: fk('carteira_id').notNull().references(() => carteiras.id),
}, (t) => [primaryKey({ columns: [t.usuarioId, t.carteiraId] })]);

// ───────────────────────── Catálogos ─────────────────────────

export const corretoras = mysqlTable('corretoras', {
  id: id(),
  nome: varchar('nome', { length: 120 }).notNull(),
  ativa: boolean('ativa').notNull().default(true),
  criadoEm: criadoEm(),
}, (t) => [uniqueIndex('uq_corretoras_nome').on(t.nome)]);

export const INDEXADORES = ['SELIC', 'PRE', 'IPCA'] as const;

/** Catálogo de títulos (preenchido pelo importador do Tesouro; gestor/admin podem ajustar). */
export const titulos = mysqlTable('titulos', {
  id: id(),
  nomeTesouro: varchar('nome_tesouro', { length: 80 }).notNull(), // ex.: "Tesouro IPCA+ com Juros Semestrais"
  indexador: mysqlEnum('indexador', INDEXADORES).notNull(),
  pagaJurosSemestrais: boolean('paga_juros_semestrais').notNull().default(false),
  vencimento: date('vencimento', { mode: 'string' }).notNull(),
}, (t) => [uniqueIndex('uq_titulos_nome_venc').on(t.nomeTesouro, t.vencimento)]);

// ───────────────────────── Lançamentos ─────────────────────────

export const STATUS_LANCAMENTO = ['ATIVA', 'CANCELADA'] as const;

export const aplicacoes = mysqlTable('aplicacoes', {
  id: id(),
  carteiraId: fk('carteira_id').notNull().references(() => carteiras.id),
  corretoraId: fk('corretora_id').notNull().references(() => corretoras.id),
  tituloId: fk('titulo_id').notNull().references(() => titulos.id),
  dataAplicacao: date('data_aplicacao', { mode: 'string' }).notNull(),
  quantidade: decimal('quantidade', { precision: 18, scale: 8 }).notNull(),
  puCompra: decimal('pu_compra', { precision: 18, scale: 8 }).notNull(),
  valorAplicado: decimal('valor_aplicado', { precision: 18, scale: 2 }).notNull(),
  taxaContratada: decimal('taxa_contratada', { precision: 9, scale: 4 }), // % a.a. (Selic: ágio/deságio)
  status: mysqlEnum('status', STATUS_LANCAMENTO).notNull().default('ATIVA'),
  motivoCancelamento: varchar('motivo_cancelamento', { length: 255 }),
  criadoPor: fk('criado_por').notNull().references(() => usuarios.id),
  criadoEm: criadoEm(),
  atualizadoEm: atualizadoEm(),
}, (t) => [
  index('ix_aplic_carteira').on(t.carteiraId, t.status),
  index('ix_aplic_titulo').on(t.tituloId),
  index('ix_aplic_corretora').on(t.corretoraId),
]);

/** Resgate sempre referente a uma aplicação (lote): o IR regressivo depende da data de cada aplicação. */
export const resgates = mysqlTable('resgates', {
  id: id(),
  /** Um resgate informado pelo usuário pode atingir vários lotes: todos compartilham o mesmo operacaoId. */
  operacaoId: varchar('operacao_id', { length: 36 }).notNull(),
  aplicacaoId: fk('aplicacao_id').notNull().references(() => aplicacoes.id),
  dataResgate: date('data_resgate', { mode: 'string' }).notNull(),
  quantidade: decimal('quantidade', { precision: 18, scale: 8 }).notNull(),
  puResgate: decimal('pu_resgate', { precision: 18, scale: 8 }).notNull(),
  valorBruto: decimal('valor_bruto', { precision: 18, scale: 2 }).notNull(),
  /** Custo (valor aplicado) correspondente à quantidade resgatada; rendimento = valorBruto - custoAplicado. */
  custoAplicado: decimal('custo_aplicado', { precision: 18, scale: 2 }).notNull(),
  ir: decimal('ir', { precision: 18, scale: 2 }).notNull().default('0.00'),
  iof: decimal('iof', { precision: 18, scale: 2 }).notNull().default('0.00'),
  taxaCustodia: decimal('taxa_custodia', { precision: 18, scale: 2 }).notNull().default('0.00'),
  valorLiquido: decimal('valor_liquido', { precision: 18, scale: 2 }).notNull(),
  status: mysqlEnum('status', STATUS_LANCAMENTO).notNull().default('ATIVA'),
  motivoCancelamento: varchar('motivo_cancelamento', { length: 255 }),
  criadoPor: fk('criado_por').notNull().references(() => usuarios.id),
  criadoEm: criadoEm(),
}, (t) => [index('ix_resg_aplicacao').on(t.aplicacaoId, t.status), index('ix_resg_data').on(t.dataResgate), index('ix_resg_operacao').on(t.operacaoId)]);

/** Juros semestrais recebidos (títulos com cupom). Um pagamento é dividido entre os lotes pela quantidade que cada um detinha na data. */
export const cupons = mysqlTable('cupons', {
  id: id(),
  operacaoId: varchar('operacao_id', { length: 36 }).notNull(),
  aplicacaoId: fk('aplicacao_id').notNull().references(() => aplicacoes.id),
  dataPagamento: date('data_pagamento', { mode: 'string' }).notNull(),
  quantidade: decimal('quantidade', { precision: 18, scale: 8 }).notNull(), // quantidade do lote na data do pagamento
  valorBruto: decimal('valor_bruto', { precision: 18, scale: 2 }).notNull(),
  iof: decimal('iof', { precision: 18, scale: 2 }).notNull().default('0.00'),
  ir: decimal('ir', { precision: 18, scale: 2 }).notNull().default('0.00'),
  valorLiquido: decimal('valor_liquido', { precision: 18, scale: 2 }).notNull(),
  status: mysqlEnum('status', STATUS_LANCAMENTO).notNull().default('ATIVA'),
  motivoCancelamento: varchar('motivo_cancelamento', { length: 255 }),
  criadoPor: fk('criado_por').notNull().references(() => usuarios.id),
  criadoEm: criadoEm(),
}, (t) => [index('ix_cupons_aplicacao').on(t.aplicacaoId), index('ix_cupons_operacao').on(t.operacaoId)]);

// ───────────────────────── Dados de mercado ─────────────────────────

/** Histórico diário de preços e taxas (Tesouro Transparente). */
export const precosTd = mysqlTable('precos_td', {
  id: id(),
  tituloId: fk('titulo_id').notNull().references(() => titulos.id),
  dataBase: date('data_base', { mode: 'string' }).notNull(),
  taxaCompra: decimal('taxa_compra', { precision: 9, scale: 4 }),
  taxaVenda: decimal('taxa_venda', { precision: 9, scale: 4 }),
  puCompra: decimal('pu_compra', { precision: 18, scale: 8 }),
  puVenda: decimal('pu_venda', { precision: 18, scale: 8 }),
  puBase: decimal('pu_base', { precision: 18, scale: 8 }),
}, (t) => [uniqueIndex('uq_precos_titulo_data').on(t.tituloId, t.dataBase)]);

/** Selic diária (BCB/SGS série 11, em % ao dia). */
export const selicDiaria = mysqlTable('selic_diaria', {
  data: date('data', { mode: 'string' }).primaryKey(),
  taxaDia: decimal('taxa_dia', { precision: 14, scale: 8 }).notNull(),
  taxaAa: decimal('taxa_aa', { precision: 9, scale: 4 }),
});

// ───────────────────────── Auditoria ─────────────────────────

export const auditoria = mysqlTable('auditoria', {
  id: id(),
  usuarioId: fk('usuario_id').references(() => usuarios.id),
  acao: varchar('acao', { length: 60 }).notNull(),
  entidade: varchar('entidade', { length: 60 }).notNull(),
  entidadeId: varchar('entidade_id', { length: 60 }),
  antes: json('antes'),
  depois: json('depois'),
  criadoEm: criadoEm(),
}, (t) => [index('ix_audit_entidade').on(t.entidade, t.entidadeId), index('ix_audit_usuario').on(t.usuarioId)]);

// ───────────────────────── Importações ─────────────────────────

export const FONTES_IMPORTACAO = ['tesouro', 'selic'] as const;
export const STATUS_IMPORTACAO = ['EXECUTANDO', 'OK', 'ERRO'] as const;

/** Histórico das execuções dos importadores (manuais e agendadas). */
export const importacoes = mysqlTable('importacoes', {
  id: id(),
  fonte: mysqlEnum('fonte', FONTES_IMPORTACAO).notNull(),
  status: mysqlEnum('status', STATUS_IMPORTACAO).notNull().default('EXECUTANDO'),
  completa: boolean('completa').notNull().default(false),
  origem: varchar('origem', { length: 20 }).notNull(), // manual | agendada | cli
  registros: int('registros').notNull().default(0),
  mensagem: varchar('mensagem', { length: 500 }),
  iniciadaPor: fk('iniciada_por').references(() => usuarios.id),
  iniciadaEm: datetime('iniciada_em', { mode: 'date' }).notNull().default(sql`CURRENT_TIMESTAMP`),
  concluidaEm: datetime('concluida_em', { mode: 'date' }),
}, (t) => [index('ix_import_fonte').on(t.fonte, t.iniciadaEm)]);
