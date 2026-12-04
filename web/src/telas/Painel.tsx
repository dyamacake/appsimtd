import { useCallback, useState } from 'react';
import { api, type Painel as DadosPainel, type PontoSerie, type PosicaoPainel } from '../api';
import { Aviso, dataBR, moeda, num, pct, ROTULO_IDX, sinal, useCarga } from './comum';

function Grafico({ serie }: { serie: PontoSerie[] }) {
  const pts = serie.filter((p) => p.carteiraPct !== null && p.selicPct !== null);
  if (pts.length < 2) return <p className="suave">Ainda não há dias suficientes com preço do Tesouro e Selic para o gráfico. Atualize os dados em “Títulos e mercado”.</p>;
  const W = 720, H = 260, m = { l: 56, r: 16, t: 14, b: 30 };
  const vals = pts.flatMap((p) => [p.carteiraAcum, p.selicAcum]);
  let min = Math.min(...vals, 0), max = Math.max(...vals, 0);
  if (max - min < 0.05) { max += 0.03; min -= 0.03; }
  const pad = (max - min) * 0.08; min -= pad; max += pad;
  const x = (i: number) => m.l + (i * (W - m.l - m.r)) / (pts.length - 1);
  const y = (v: number) => m.t + ((max - v) * (H - m.t - m.b)) / (max - min);
  const linha = (k: 'carteiraAcum' | 'selicAcum') => pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join(' ');
  const ticks = [0, 1, 2, 3, 4].map((i) => min + ((max - min) * i) / 4);
  const rotulosX = [0, Math.floor((pts.length - 1) / 2), pts.length - 1];
  const f = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <figure className="grafico">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Rentabilidade acumulada da carteira (${f(pts[pts.length - 1]!.carteiraAcum)}%) comparada à Selic (${f(pts[pts.length - 1]!.selicAcum)}%) de ${dataBR(pts[0]!.data)} a ${dataBR(pts[pts.length - 1]!.data)}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} className="grade" />
            <text x={m.l - 8} y={y(t) + 4} textAnchor="end" className="eixo">{f(t)}%</text>
          </g>
        ))}
        <line x1={m.l} x2={W - m.r} y1={y(0)} y2={y(0)} className="zero" />
        <path d={linha('selicAcum')} className="linha-selic" />
        <path d={linha('carteiraAcum')} className="linha-carteira" />
        {rotulosX.map((i) => <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'} className="eixo">{dataBR(pts[i]!.data)}</text>)}
      </svg>
      <figcaption>
        <span className="leg"><svg width="28" height="8" aria-hidden="true"><line x1="0" x2="28" y1="4" y2="4" className="linha-carteira" /></svg> Carteira {pct(pts[pts.length - 1]!.carteiraAcum)}</span>
        <span className="leg"><svg width="28" height="8" aria-hidden="true"><line x1="0" x2="28" y1="4" y2="4" className="linha-selic" /></svg> Selic {pct(pts[pts.length - 1]!.selicAcum)}</span>
        <span className="suave">Acumulado composto nos dias com preço e Selic disponíveis.</span>
      </figcaption>
    </figure>
  );
}

function Cartao({ titulo, valor, detalhe, tom }: { titulo: string; valor: string; detalhe?: string; tom?: string }) {
  return <div className="cartao"><span className="suave">{titulo}</span><strong className={`valor ${tom ?? ''}`}>{valor}</strong>{detalhe && <span className="suave">{detalhe}</span>}</div>;
}

type Grupo = { nome: string; aplicado: number; atualizado: number; rend: number };
function agrupar(ps: PosicaoPainel[], chave: (p: PosicaoPainel) => string): Grupo[] {
  const m = new Map<string, Grupo>();
  for (const p of ps) {
    if (p.valorAtualizado === null) continue;
    const g = m.get(chave(p)) ?? { nome: chave(p), aplicado: 0, atualizado: 0, rend: 0 };
    g.aplicado += Number(p.valorAplicado); g.atualizado += Number(p.valorAtualizado); g.rend += Number(p.rendimento);
    m.set(g.nome, g);
  }
  return [...m.values()].sort((a, b) => b.atualizado - a.atualizado);
}
const TabelaGrupo = ({ titulo, grupos }: { titulo: string; grupos: Grupo[] }) => (
  <div className="rolagem">
    <table>
      <thead><tr><th>{titulo}</th><th className="n">Aplicado</th><th className="n">Atualizado</th><th className="n">Rendimento</th></tr></thead>
      <tbody>
        {grupos.map((g) => (
          <tr key={g.nome}><td>{g.nome}</td><td className="n">{num(g.aplicado, 2)}</td><td className="n">{num(g.atualizado, 2)}</td>
            <td className={`n ${sinal(g.rend)}`}>{num(g.rend, 2)}{g.aplicado > 0 ? ` (${pct((g.rend / g.aplicado) * 100)})` : ''}</td></tr>
        ))}
      </tbody>
    </table>
  </div>
);

export default function Painel() {
  const [carteiraId, setCarteiraId] = useState('');
  const [corretoraId, setCorretoraId] = useState('');
  const [base, setBase] = useState<'resgate' | 'base'>('resgate');
  const [dias, setDias] = useState(90);
  const carteiras = useCarga(api.carteiras);
  const corretoras = useCarga(api.corretoras);
  const buscar = useCallback(() => api.painel({ carteiraId, corretoraId, base, dias }), [carteiraId, corretoraId, base, dias]);
  const { dados, erro } = useCarga(buscar);

  const d: DadosPainel | null = dados;
  const r = d?.resumo;
  const defasado = d && r?.dataReferencia ? Math.round((Date.parse(d.hoje) - Date.parse(r.dataReferencia)) / 86_400_000) : 0;
  const ultimos = d ? [...d.serie].reverse().slice(0, 10) : [];

  return (
    <section>
      <h2>Painel</h2>
      <div className="faixa filtros">
        <label className="campo"><span>Carteira</span>
          <select value={carteiraId} onChange={(e) => setCarteiraId(e.target.value)}>
            <option value="">Todas as minhas carteiras</option>{carteiras.dados?.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select></label>
        <label className="campo"><span>Corretora</span>
          <select value={corretoraId} onChange={(e) => setCorretoraId(e.target.value)}>
            <option value="">Todas</option>{corretoras.dados?.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select></label>
        <label className="campo"><span>Valor atualizado pelo</span>
          <select value={base} onChange={(e) => setBase(e.target.value as 'resgate' | 'base')}>
            <option value="resgate">PU de resgate (o que você receberia)</option><option value="base">PU Base (marcação a mercado do Tesouro)</option>
          </select></label>
        <label className="campo"><span>Gráfico</span>
          <select value={dias} onChange={(e) => setDias(Number(e.target.value))}>
            <option value={30}>Últimos 30 dias</option><option value={90}>Últimos 90 dias</option><option value={180}>Últimos 180 dias</option><option value={365}>Último ano</option>
          </select></label>
      </div>
      <Aviso erro={erro || carteiras.erro} />
      {r && r.posicoesSemPreco > 0 && <p className="erro" role="alert">{r.posicoesSemPreco} posição(ões) sem preço do Tesouro: o valor atualizado e o resultado total não incluem esses ativos.</p>}
      {defasado > 5 && <p className="erro" role="alert">Os preços mais recentes do Tesouro são de {dataBR(r?.dataReferencia)}. Atualize os dados em “Títulos e mercado”.</p>}

      {d && r && (
        <>
          <div className="cartoes">
            <Cartao titulo="Valor aplicado (em aberto)" valor={moeda(r.valorAplicado)} detalhe="Custo dos títulos que ainda estão na carteira" />
            <Cartao titulo="Valor atualizado" valor={moeda(r.valorAtualizado)} detalhe={r.dataReferencia ? `Preços de ${dataBR(r.dataReferencia)}` : 'Sem preços'} />
            <Cartao titulo="Rendimento" valor={moeda(r.rendimento)} tom={sinal(r.rendimento)} detalhe={pct(r.rentabilidadePct)} />
            <Cartao titulo="Valorização do dia" valor={moeda(r.valorizacaoDia)} tom={sinal(r.valorizacaoDia)} detalhe={pct(r.valorizacaoDiaPct, 3)} />
            <Cartao titulo="Selic do dia" valor={r.selicDiaPct === null ? '—' : `${r.selicDiaPct.toLocaleString('pt-BR', { minimumFractionDigits: 4 })}% a.d.`}
              detalhe={r.selicData ? `${dataBR(r.selicData)} · carteira ${r.diferencaPP === null ? '—' : `${r.diferencaPP > 0 ? '+' : r.diferencaPP < 0 ? '−' : ''}${Math.abs(r.diferencaPP).toLocaleString('pt-BR', { minimumFractionDigits: 3 })} p.p.`} vs Selic` : 'Sem dado da Selic'} />
            <Cartao titulo="Líquido estimado (se resgatar hoje)" valor={moeda(r.liquidoEstimado)} detalhe={`Imposto estimado ${moeda(r.impostoEstimado)}`} />
          </div>

          <h3>Valorização da carteira × Selic</h3>
          <Grafico serie={d.serie} />
          {ultimos.length > 0 && (
            <div className="rolagem">
              <table>
                <thead><tr><th>Dia</th><th className="n">Carteira</th><th className="n">Selic (do dia)</th><th className="n">Diferença</th></tr></thead>
                <tbody>
                  {ultimos.map((p) => (
                    <tr key={p.data}><td>{dataBR(p.data)}</td><td className={`n ${sinal(p.carteiraPct)}`}>{pct(p.carteiraPct, 3)}</td><td className="n">{p.selicPct === null ? 'ainda não divulgada' : pct(p.selicPct, 4)}</td>
                      <td className="n">{p.carteiraPct !== null && p.selicPct !== null ? `${p.carteiraPct - p.selicPct > 0 ? '+' : p.carteiraPct - p.selicPct < 0 ? '−' : ''}${Math.abs(p.carteiraPct - p.selicPct).toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} p.p.` : '—'}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h3>Posições por ativo</h3>
          <div className="rolagem">
            <table>
              <thead><tr><th>Carteira · corretora</th><th>Título</th><th>Característica</th><th className="n">Taxa contratada (% a.a.)</th><th className="n">Saldo (qtd.)</th><th className="n">Aplicado (R$)</th><th className="n">PU atual (R$)</th><th className="n">Atualizado (R$)</th><th className="n">Rendimento</th><th className="n">Dia</th><th className="n">Imposto estimado</th><th className="n">Líquido estimado</th></tr></thead>
              <tbody>
                {d.posicoes.map((p) => (
                  <tr key={`${p.carteiraId}|${p.corretoraId}|${p.tituloId}`}>
                    <td>{p.carteira}<br /><span className="suave">{p.corretora}</span></td>
                    <td>{p.titulo}<br /><span className="suave">venc. {dataBR(p.vencimento)}</span></td>
                    <td>{ROTULO_IDX[p.indexador]}{p.pagaJuros ? ', juros semestrais' : ''}</td>
                    <td className="n">{p.taxaMedia ? num(p.taxaMedia, 2) : '—'}</td>
                    <td className="n">{num(p.saldo, 4)}</td><td className="n">{num(p.valorAplicado, 2)}</td>
                    <td className="n">{p.puAtual ? num(p.puAtual, 2) : '—'}<br /><span className="suave">{p.dataPreco ? dataBR(p.dataPreco) : 'sem preço'}</span></td>
                    <td className="n">{p.valorAtualizado ? num(p.valorAtualizado, 2) : '—'}</td>
                    <td className={`n ${sinal(p.rendimento)}`}>{p.rendimento ? num(p.rendimento, 2) : '—'}<br /><span>{pct(p.rentabilidadePct)}</span></td>
                    <td className={`n ${sinal(p.valorizacaoDiaPct)}`}>{pct(p.valorizacaoDiaPct, 3)}<br /><span className="suave">{p.valorizacaoDia ? `R$ ${num(p.valorizacaoDia, 2)}` : ''}</span></td>
                    <td className="n">{p.impostoEstimado ? num(p.impostoEstimado, 2) : '—'}</td><td className="n">{p.liquidoEstimado ? num(p.liquidoEstimado, 2) : '—'}</td>
                  </tr>
                ))}
                {d.posicoes.length === 0 && <tr><td colSpan={12} className="vazio">Nenhuma posição em aberto para o filtro escolhido. Registre aplicações na aba “Aplicações”.</td></tr>}
              </tbody>
            </table>
          </div>

          {d.posicoes.length > 0 && (
            <div className="duas-colunas">
              {!corretoraId && <div><h3>Por corretora</h3><TabelaGrupo titulo="Corretora" grupos={agrupar(d.posicoes, (p) => p.corretora)} /></div>}
              {!carteiraId && <div><h3>Por carteira</h3><TabelaGrupo titulo="Carteira" grupos={agrupar(d.posicoes, (p) => p.carteira)} /></div>}
            </div>
          )}

          <h3>Já realizado</h3>
          <div className="cartoes">
            <Cartao titulo={`Resgates (${d.resgatado.operacoes} operação(ões))`} valor={moeda(d.resgatado.valorLiquido)} detalhe={`Bruto ${moeda(d.resgatado.valorBruto)} · IR ${moeda(d.resgatado.ir)} · IOF ${moeda(d.resgatado.iof)}`} />
            <Cartao titulo="Juros semestrais recebidos (líquido)" valor={moeda(d.juros.valorLiquido)} detalhe={`Bruto ${moeda(d.juros.valorBruto)} · IR ${moeda(d.juros.ir)}`} />
            <Cartao titulo="Resultado total líquido" valor={r.resultadoTotal === null ? '—' : moeda(r.resultadoTotal)} tom={sinal(r.resultadoTotal)}
              detalhe={r.resultadoTotal === null ? 'Indisponível: há posição sem preço' : `${pct(r.resultadoTotalPct)} sobre ${moeda(r.aplicadoTotal)} aplicados (em aberto + resgatado + juros, após impostos estimados)`} />
          </div>
          <p className="suave">Os valores em aberto são estimativas: o imposto considera um resgate hoje e a taxa de custódia da B3 não está incluída. O que foi resgatado e os juros usam os valores lançados.</p>
        </>
      )}
    </section>
  );
}
