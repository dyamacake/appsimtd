export type Perfil = 'admin' | 'gestor' | 'operador' | 'consulta';
export type Usuario = {
  id: number; nome: string; email: string; perfil: Perfil;
  trocarSenha: boolean; permissoes: string[];
};
export type Carteira = { id: number; nome: string; titular: string | null; ativa: boolean };
export type Corretora = { id: number; nome: string; ativa: boolean };
export type UsuarioAdm = {
  id: number; nome: string; email: string; perfil: Perfil; ativo: boolean;
  trocarSenha: boolean; bloqueadoAte: string | null; carteiras: number[];
};
export type Titulo = {
  id: number; nomeTesouro: string; indexador: 'SELIC' | 'PRE' | 'IPCA'; pagaJurosSemestrais: number | boolean;
  vencimento: string; dataBase: string | null;
  taxaCompra: string | null; puCompra: string | null; // investir (Tesouro vende ao investidor)
  taxaVenda: string | null; puVenda: string | null;   // resgatar (investidor revende ao Tesouro)
};
export type Posicao = {
  carteiraId: number; carteira: string; corretoraId: number; corretora: string;
  tituloId: number; titulo: string; vencimento: string; pagaJurosSemestrais: number | boolean; saldo: string; lotes: number;
};
export type Aplicacao = {
  id: number; carteiraId: number; carteira: string; corretoraId: number; corretora: string;
  tituloId: number; titulo: string; vencimento: string; indexador: 'SELIC' | 'PRE' | 'IPCA';
  pagaJurosSemestrais: number | boolean; dataAplicacao: string; quantidade: string; puCompra: string;
  valorAplicado: string; taxaContratada: string | null; status: 'ATIVA' | 'CANCELADA';
  motivoCancelamento: string | null; criadoPor: number; criadoPorNome: string; saldoQuantidade: string;
};
export type SugestaoPreco = {
  dataBase: string; taxaCompra: string | null; taxaVenda: string | null; puCompra: string | null; puVenda: string | null;
} | null;
export type ItemPlano = {
  aplicacaoId: number; dataAplicacao: string; dias: number; quantidade: string; valorBruto: string;
  custoAplicado: string; rendimento: string; aliquotaIOF: string; aliquotaIR: string;
  iof: string; ir: string; taxaCustodia: string; valorLiquido: string;
};
export type Plano = {
  pu: { pu: string; origem: 'tesouro' | 'informado'; dataBase: string | null };
  itens: ItemPlano[]; saldoTotal: string; valorMaximo: string;
  totais: { quantidade: string; valorBruto: string; custoAplicado: string; rendimento: string; iof: string; ir: string; taxaCustodia: string; valorLiquido: string };
};
export type EntradaResgate = {
  carteiraId: number; corretoraId: number; tituloId: number; dataResgate: string;
  modo: 'valor' | 'quantidade'; valor?: string; quantidade?: string; pu?: string;
  ajustes?: { aplicacaoId: number; ir?: string; iof?: string; taxaCustodia?: string }[];
};
export type LinhaResgate = {
  id: number; operacaoId: string; dataResgate: string; carteiraId: number; carteira: string; corretora: string;
  titulo: string; vencimento: string; dataAplicacao: string; quantidade: string; puResgate: string;
  valorBruto: string; custoAplicado: string; rendimento: string; iof: string; ir: string; taxaCustodia: string;
  valorLiquido: string; status: 'ATIVA' | 'CANCELADA'; motivoCancelamento: string | null; criadoPor: number; criadoPorNome: string;
};
export type Importacao = {
  id: number; fonte: 'tesouro' | 'selic'; status: 'EXECUTANDO' | 'OK' | 'ERRO'; origem: string;
  registros: number; mensagem: string | null; iniciadaEm: string; concluidaEm: string | null;
};
export type StatusImportacao = {
  emAndamento: boolean; ultimaDataPrecos: string | null; ultimaDataSelic: string | null; ultimas: Importacao[];
};

export type PontoSerie = { data: string; carteiraPct: number | null; selicPct: number | null; carteiraAcum: number; selicAcum: number };
export type PosicaoPainel = {
  carteiraId: number; carteira: string; corretoraId: number; corretora: string; tituloId: number; titulo: string;
  vencimento: string; indexador: 'SELIC' | 'PRE' | 'IPCA'; pagaJuros: boolean; lotes: number; saldo: string; valorAplicado: string;
  taxaMedia: string | null; puAtual: string | null; dataPreco: string | null; semPreco: boolean;
  valorAtualizado: string | null; rendimento: string | null; rentabilidadePct: number | null;
  impostoEstimado: string | null; liquidoEstimado: string | null; valorizacaoDia: string | null; valorizacaoDiaPct: number | null;
};
export type Painel = {
  base: 'resgate' | 'base'; dias: number; hoje: string;
  resumo: {
    valorAplicado: string; valorAtualizado: string; rendimento: string; rentabilidadePct: number | null;
    impostoEstimado: string; liquidoEstimado: string; valorizacaoDia: string; valorizacaoDiaPct: number | null;
    selicDiaPct: number | null; selicData: string | null; diferencaPP: number | null; dataReferencia: string | null;
    posicoesSemPreco: number; aplicadoTotal: string; resultadoTotal: string | null; resultadoTotalPct: number | null;
  };
  posicoes: PosicaoPainel[]; serie: PontoSerie[];
  resgatado: { operacoes: number; valorBruto: string; rendimento: string; iof: string; ir: string; taxaCustodia: string; valorLiquido: string };
  juros: { valorBruto: string; iof: string; ir: string; valorLiquido: string };
};
export type ItemCupom = { aplicacaoId: number; dataAplicacao: string; dias: number; quantidade: string; valorBruto: string; aliquotaIR: string; iof: string; ir: string; valorLiquido: string };
export type PlanoCupom = { itens: ItemCupom[]; totais: { valorBruto: string; iof: string; ir: string; valorLiquido: string } };
export type EntradaCupom = {
  carteiraId: number; corretoraId: number; tituloId: number; dataPagamento: string; valorBruto: string;
  ajustes?: { aplicacaoId: number; iof?: string; ir?: string }[];
};
export type LinhaCupom = {
  id: number; operacaoId: string; dataPagamento: string; carteiraId: number; carteira: string; corretora: string; titulo: string;
  vencimento: string; dataAplicacao: string; quantidade: string; valorBruto: string; iof: string; ir: string; valorLiquido: string;
  status: 'ATIVA' | 'CANCELADA'; motivoCancelamento: string | null; criadoPor: number; criadoPorNome: string;
};

export type TipoLinhaExtrato = 'aplicacao' | 'resgate' | 'juros' | 'ignorar';
export type LinhaExtrato = {
  n: number; data: string | null; produto: string; movimentacao: string; entradaSaida: string; instituicao: string;
  quantidade: string | null; pu: string | null; valor: string | null; tipo: TipoLinhaExtrato;
  tituloId: number | null; corretoraId: number | null; duplicada: boolean; avisos: string[]; selecionada: boolean;
  candidatos: { id: number; rotulo: string }[];
};
export type AnaliseExtrato = {
  arquivo: string; colunas: Record<string, string>; linhas: LinhaExtrato[];
  resumo: { total: number; aplicacoes: number; resgates: number; juros: number; ignoradas: number; duplicadas: number; selecionadas: number };
};

export class ErroApi extends Error {
  constructor(message: string, public status: number) { super(message); }
}

async function chamar<T>(caminho: string, metodo = 'GET', corpo?: unknown): Promise<T> {
  const ehForm = corpo instanceof FormData;
  const r = await fetch(`/api${caminho}`, {
    method: metodo,
    headers: corpo !== undefined && !ehForm ? { 'Content-Type': 'application/json' } : undefined,
    body: corpo === undefined ? undefined : ehForm ? corpo : JSON.stringify(corpo),
  });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroApi(dados.erro ?? 'Não foi possível concluir a operação.', r.status);
  return dados as T;
}

export const api = {
  eu: () => chamar<Usuario>('/auth/me'),
  entrar: (email: string, senha: string) => chamar<Usuario>('/auth/login', 'POST', { email, senha }),
  sair: () => chamar<{ ok: true }>('/auth/logout', 'POST'),
  trocarSenha: (senhaAtual: string, novaSenha: string) =>
    chamar<{ ok: true }>('/auth/trocar-senha', 'POST', { senhaAtual, novaSenha }),

  carteiras: () => chamar<Carteira[]>('/carteiras'),
  criarCarteira: (d: { nome: string; titular?: string }) => chamar('/carteiras', 'POST', d),
  alterarCarteira: (id: number, d: Partial<Carteira>) => chamar(`/carteiras/${id}`, 'PATCH', d),

  corretoras: () => chamar<Corretora[]>('/corretoras'),
  criarCorretora: (nome: string) => chamar('/corretoras', 'POST', { nome }),
  alterarCorretora: (id: number, d: Partial<Corretora>) => chamar(`/corretoras/${id}`, 'PATCH', d),

  titulos: (todos = false) => chamar<Titulo[]>(`/titulos?todos=${todos}`),
  statusImportacao: () => chamar<StatusImportacao>('/importacoes'),
  importar: (fonte: 'tudo' | 'tesouro' | 'selic', completo: boolean) =>
    chamar('/importacoes/executar', 'POST', { fonte, completo }),

  posicoes: () => chamar<Posicao[]>('/posicoes'),
  sugestaoPreco: (tituloId: number, data: string) => chamar<SugestaoPreco>(`/precos/sugestao?tituloId=${tituloId}&data=${data}`),
  aplicacoes: (todas: boolean) => chamar<Aplicacao[]>(`/aplicacoes?situacao=${todas ? 'todas' : 'ativas'}`),
  criarAplicacao: (d: Record<string, unknown>) => chamar<{ id: number }>('/aplicacoes', 'POST', d),
  cancelarAplicacao: (id: number, motivo: string) => chamar(`/aplicacoes/${id}/cancelar`, 'POST', { motivo }),
  simularResgate: (d: EntradaResgate) => chamar<Plano>('/resgates/simular', 'POST', d),
  confirmarResgate: (d: EntradaResgate) => chamar<{ operacaoId: string; lotes: number }>('/resgates', 'POST', d),
  resgates: (todos: boolean) => chamar<LinhaResgate[]>(`/resgates?situacao=${todos ? 'todos' : 'ativos'}`),
  cancelarResgate: (operacaoId: string, motivo: string) => chamar(`/resgates/operacoes/${operacaoId}/cancelar`, 'POST', { motivo }),

  painel: (p: { carteiraId?: string; corretoraId?: string; base: 'resgate' | 'base'; dias: number }) => {
    const q = new URLSearchParams({ base: p.base, dias: String(p.dias) });
    if (p.carteiraId) q.set('carteiraId', p.carteiraId);
    if (p.corretoraId) q.set('corretoraId', p.corretoraId);
    return chamar<Painel>(`/painel?${q}`);
  },
  cupons: (todos: boolean) => chamar<LinhaCupom[]>(`/cupons?situacao=${todos ? 'todos' : 'ativos'}`),
  simularCupom: (d: EntradaCupom) => chamar<PlanoCupom>('/cupons/simular', 'POST', d),
  confirmarCupom: (d: EntradaCupom) => chamar<{ operacaoId: string }>('/cupons', 'POST', d),
  cancelarCupom: (operacaoId: string, motivo: string) => chamar(`/cupons/operacoes/${operacaoId}/cancelar`, 'POST', { motivo }),

  analisarExtrato: (form: FormData) => chamar<AnaliseExtrato>('/extrato/analisar', 'POST', form),
  confirmarExtrato: (d: { carteiraId: number; arquivo: string; linhas: Record<string, unknown>[] }) =>
    chamar<{ criados: { aplicacoes: number; resgates: number; juros: number } }>('/extrato/confirmar', 'POST', d),

  usuarios: () => chamar<UsuarioAdm[]>('/usuarios'),
  criarUsuario: (d: { nome: string; email: string; perfil: Perfil; senhaProvisoria: string; carteiras: number[] }) =>
    chamar('/usuarios', 'POST', d),
  alterarUsuario: (id: number, d: Record<string, unknown>) => chamar(`/usuarios/${id}`, 'PATCH', d),
};

export const mensagemErro = (e: unknown) =>
  e instanceof ErroApi ? e.message : 'Servidor indisponível. Verifique se a API está rodando.';
