import { useCallback, useState, type FormEvent } from 'react';
import { api, mensagemErro, type EntradaCupom, type LinhaCupom, type PlanoCupom, type Usuario } from '../api';
import { Aviso, dataBR, hojeISO, num, paraApi, podeCancelar, useCarga } from './comum';

type Edicao = Record<number, { iof: string; ir: string }>;
const n = (v: string) => Number(paraApi(v) || 0);

export default function Juros({ usuario }: { usuario: Usuario }) {
  const posicoes = useCarga(api.posicoes);
  const [todos, setTodos] = useState(false);
  const buscar = useCallback(() => api.cupons(todos), [todos]);
  const hist = useCarga(buscar);
  const pode = usuario.permissoes.includes('lancamentos:criar');

  const [posicao, setPosicao] = useState('');
  const [data, setData] = useState(hojeISO());
  const [valor, setValor] = useState('');
  const [plano, setPlano] = useState<PlanoCupom | null>(null);
  const [edicao, setEdicao] = useState<Edicao>({});
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const comJuros = posicoes.dados?.filter((p) => p.pagaJurosSemestrais) ?? [];
  const pos = comJuros.find((p) => `${p.carteiraId}|${p.corretoraId}|${p.tituloId}` === posicao);

  const entrada = (): EntradaCupom | null => pos ? { carteiraId: pos.carteiraId, corretoraId: pos.corretoraId, tituloId: pos.tituloId, dataPagamento: data, valorBruto: paraApi(valor) } : null;

  async function simular(e: FormEvent) {
    e.preventDefault(); setErro(''); setPlano(null);
    const ent = entrada(); if (!ent) return;
    setOcupado(true);
    try {
      const p = await api.simularCupom(ent);
      setPlano(p); setEdicao(Object.fromEntries(p.itens.map((i) => [i.aplicacaoId, { iof: i.iof, ir: i.ir }])));
    } catch (x) { setErro(mensagemErro(x)); } finally { setOcupado(false); }
  }
  async function confirmar() {
    const ent = entrada(); if (!ent || !plano) return;
    setErro(''); setOcupado(true);
    try {
      const ajustes = plano.itens.flatMap((i) => {
        const e = edicao[i.aplicacaoId]; if (!e) return [];
        const aj: { aplicacaoId: number; iof?: string; ir?: string } = { aplicacaoId: i.aplicacaoId };
        if (Math.abs(n(e.iof) - Number(i.iof)) > 0.0001) aj.iof = paraApi(e.iof) || '0';
        if (Math.abs(n(e.ir) - Number(i.ir)) > 0.0001) aj.ir = paraApi(e.ir) || '0';
        return Object.keys(aj).length > 1 ? [aj] : [];
      });
      await api.confirmarCupom({ ...ent, ajustes });
      setPlano(null); setPosicao(''); setValor('');
      hist.recarregar();
    } catch (x) { setErro(mensagemErro(x)); } finally { setOcupado(false); }
  }
  async function cancelar(op: string) {
    const motivo = window.prompt('Motivo do cancelamento (mínimo 3 caracteres):');
    if (!motivo) return;
    setErro('');
    try { await api.cancelarCupom(op, motivo); hist.recarregar(); } catch (x) { setErro(mensagemErro(x)); }
  }

  const grupos = new Map<string, LinhaCupom[]>();
  hist.dados?.forEach((l) => grupos.set(l.operacaoId, [...(grupos.get(l.operacaoId) ?? []), l]));
  const soma = (ls: LinhaCupom[], k: 'valorBruto' | 'iof' | 'ir' | 'valorLiquido') => ls.reduce((s, l) => s + Number(l[k]), 0);
  const liquido = (bruto: string, e: { iof: string; ir: string }) => Number(bruto) - n(e.iof) - n(e.ir);
  const campo = (id: number, k: 'iof' | 'ir', rotulo: string) => (
    <input className="mini" inputMode="decimal" aria-label={rotulo} value={edicao[id]?.[k] ?? ''}
      onChange={(e) => setEdicao((x) => ({ ...x, [id]: { ...(x[id] ?? { iof: '0', ir: '0' }), [k]: e.target.value } }))} />
  );
  const fmt = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <section>
      <h2>Juros semestrais</h2>
      <p className="suave">Registre os juros (cupons) recebidos dos títulos que os pagam: Tesouro IPCA+ com Juros Semestrais e Tesouro Prefixado com Juros Semestrais.</p>
      {pode && (
        <form className="painel-form" onSubmit={simular}>
          <h3>Novo recebimento de juros</h3>
          <label className="campo"><span>Ativo (carteira · corretora · título)</span>
            <select value={posicao} onChange={(e) => { setPosicao(e.target.value); setPlano(null); }} required>
              <option value="">{comJuros.length === 0 ? 'Nenhuma posição com juros semestrais' : 'Selecione…'}</option>
              {comJuros.map((p) => <option key={`${p.carteiraId}|${p.corretoraId}|${p.tituloId}`} value={`${p.carteiraId}|${p.corretoraId}|${p.tituloId}`}>{p.carteira} · {p.corretora} · {p.titulo} (venc. {dataBR(p.vencimento)})</option>)}
            </select></label>
          <label className="campo"><span>Data do pagamento</span><input type="date" value={data} max={hojeISO()} onChange={(e) => { setData(e.target.value); setPlano(null); }} required /></label>
          <label className="campo"><span>Valor bruto dos juros recebidos (R$, total do ativo)</span><input inputMode="decimal" value={valor} onChange={(e) => { setValor(e.target.value); setPlano(null); }} required placeholder="Ex.: 1.234,56" /></label>
          <Aviso erro={!plano ? erro : ''} />
          <div className="botoes"><button disabled={ocupado || !pos}>{ocupado ? 'Calculando…' : 'Simular'}</button></div>
        </form>
      )}

      {plano && (
        <div className="painel-form larga">
          <h3>Simulação</h3>
          <p className="suave">O valor é dividido entre os lotes pela quantidade que cada um tinha na data. O IR é regressivo pelo prazo de cada lote; ajuste IOF e IR se o seu extrato mostrar valores diferentes.</p>
          <div className="rolagem">
            <table>
              <thead><tr><th>Lote (aplicação)</th><th className="n">Dias</th><th className="n">Qtd.</th><th className="n">Bruto</th><th className="n">IOF</th><th className="n">IR</th><th className="n">Líquido</th></tr></thead>
              <tbody>
                {plano.itens.map((i) => (
                  <tr key={i.aplicacaoId}>
                    <td>{dataBR(i.dataAplicacao)}</td><td className="n">{i.dias}</td><td className="n">{num(i.quantidade, 4)}</td><td className="n">{num(i.valorBruto, 2)}</td>
                    <td className="n">{campo(i.aplicacaoId, 'iof', `IOF do lote de ${dataBR(i.dataAplicacao)}`)}</td>
                    <td className="n">{campo(i.aplicacaoId, 'ir', `IR do lote de ${dataBR(i.dataAplicacao)}`)}<br /><span className="suave">alíq. {i.aliquotaIR}%</span></td>
                    <td className="n">{fmt(liquido(i.valorBruto, edicao[i.aplicacaoId] ?? i))}</td>
                  </tr>
                ))}
                <tr className="total"><td colSpan={3}>Total</td><td className="n">{num(plano.totais.valorBruto, 2)}</td><td colSpan={2} /><td className="n">{fmt(plano.itens.reduce((s, i) => s + liquido(i.valorBruto, edicao[i.aplicacaoId] ?? i), 0))}</td></tr>
              </tbody>
            </table>
          </div>
          <Aviso erro={erro} />
          <div className="botoes"><button onClick={confirmar} disabled={ocupado}>Confirmar recebimento</button><button className="secundario" onClick={() => setPlano(null)}>Descartar</button></div>
        </div>
      )}

      <h3>Juros recebidos</h3>
      <label className="check"><input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} /> Mostrar lançamentos cancelados</label>
      {!pode && <Aviso erro={erro} />}
      <Aviso erro={hist.erro} />
      <div className="rolagem">
        <table>
          <thead><tr><th>Data</th><th>Carteira · corretora</th><th>Título / lote</th><th className="n">Bruto</th><th className="n">IOF</th><th className="n">IR</th><th className="n">Líquido</th><th>Situação</th><th /></tr></thead>
          <tbody>
            {[...grupos.entries()].map(([op, ls]) => {
              const h = ls[0]!; const cancelado = h.status === 'CANCELADA';
              return [
                <tr key={op} className={`grupo-linha ${cancelado ? 'cancelado' : ''}`}>
                  <td>{dataBR(h.dataPagamento)}</td><td>{h.carteira} · {h.corretora}</td><td>{h.titulo}<br /><span className="suave">venc. {dataBR(h.vencimento)}</span></td>
                  <td className="n">{num(soma(ls, 'valorBruto'), 2)}</td><td className="n">{num(soma(ls, 'iof'), 2)}</td><td className="n">{num(soma(ls, 'ir'), 2)}</td>
                  <td className="n"><strong>{num(soma(ls, 'valorLiquido'), 2)}</strong></td>
                  <td>{cancelado ? <span title={h.motivoCancelamento ?? ''}>Cancelado</span> : 'Ativo'}</td>
                  <td>{!cancelado && podeCancelar(usuario.permissoes, usuario.id, h.criadoPor) && <button className="secundario" onClick={() => cancelar(op)}>Cancelar</button>}</td>
                </tr>,
                ...(ls.length > 1 ? ls.map((l) => (
                  <tr key={l.id} className={`detalhe ${cancelado ? 'cancelado' : ''}`}>
                    <td /><td /><td className="suave">lote de {dataBR(l.dataAplicacao)} · {num(l.quantidade, 4)} títulos</td>
                    <td className="n">{num(l.valorBruto, 2)}</td><td className="n">{num(l.iof, 2)}</td><td className="n">{num(l.ir, 2)}</td><td className="n">{num(l.valorLiquido, 2)}</td><td /><td />
                  </tr>
                )) : []),
              ];
            })}
            {grupos.size === 0 && <tr><td colSpan={9} className="vazio">Nenhum recebimento de juros registrado.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
