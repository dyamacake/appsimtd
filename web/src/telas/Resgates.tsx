import { useCallback, useState, type FormEvent } from 'react';
import { api, mensagemErro, type EntradaResgate, type ItemPlano, type LinhaResgate, type Plano, type Usuario } from '../api';
import { Aviso, dataBR, hojeISO, num, paraApi, podeCancelar, useCarga } from './comum';

type Edicao = Record<number, { ir: string; iof: string; taxaCustodia: string }>;
const n = (v: string) => Number(paraApi(v) || 0);
const liquidoLinha = (i: ItemPlano, e: Edicao[number]) => Number(i.valorBruto) - n(e.ir) - n(e.iof) - n(e.taxaCustodia);

export default function Resgates({ usuario }: { usuario: Usuario }) {
  const posicoes = useCarga(api.posicoes);
  const [todos, setTodos] = useState(false);
  const buscar = useCallback(() => api.resgates(todos), [todos]);
  const hist = useCarga(buscar);
  const pode = usuario.permissoes.includes('lancamentos:criar');

  const [posicao, setPosicao] = useState('');
  const [data, setData] = useState(hojeISO());
  const [modo, setModo] = useState<'valor' | 'quantidade'>('valor');
  const [valor, setValor] = useState('0');
  const [quantidade, setQuantidade] = useState('');
  const [pu, setPu] = useState('');
  const [plano, setPlano] = useState<Plano | null>(null);
  const [edicao, setEdicao] = useState<Edicao>({});
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const pos = posicoes.dados?.find((p) => `${p.carteiraId}|${p.corretoraId}|${p.tituloId}` === posicao);

  function entrada(): EntradaResgate | null {
    if (!pos) return null;
    return {
      carteiraId: pos.carteiraId, corretoraId: pos.corretoraId, tituloId: pos.tituloId, dataResgate: data, modo,
      ...(modo === 'valor' ? { valor: paraApi(valor || '0') } : { quantidade: paraApi(quantidade) }),
      ...(pu.trim() ? { pu: paraApi(pu) } : {}),
    };
  }
  async function simular(e: FormEvent) {
    e.preventDefault(); setErro(''); setPlano(null);
    const ent = entrada(); if (!ent) return;
    setOcupado(true);
    try {
      const p = await api.simularResgate(ent);
      setPlano(p);
      setEdicao(Object.fromEntries(p.itens.map((i) => [i.aplicacaoId, { ir: i.ir, iof: i.iof, taxaCustodia: i.taxaCustodia }])));
    } catch (x) { setErro(mensagemErro(x)); } finally { setOcupado(false); }
  }
  async function confirmar() {
    const ent = entrada(); if (!ent || !plano) return;
    setErro(''); setOcupado(true);
    try {
      // mantém o mesmo PU que o usuário viu na simulação
      // só envia como ajuste o que o usuário alterou em relação à simulação
      const ajustes = plano.itens.flatMap((i) => {
        const e = edicao[i.aplicacaoId];
        if (!e) return [];
        const mudou = (k: 'ir' | 'iof' | 'taxaCustodia') => Math.abs(n(e[k]) - Number(i[k])) > 0.0001;
        const aj: { aplicacaoId: number; ir?: string; iof?: string; taxaCustodia?: string } = { aplicacaoId: i.aplicacaoId };
        if (mudou('ir')) aj.ir = paraApi(e.ir) || '0';
        if (mudou('iof')) aj.iof = paraApi(e.iof) || '0';
        if (mudou('taxaCustodia')) aj.taxaCustodia = paraApi(e.taxaCustodia) || '0';
        return Object.keys(aj).length > 1 ? [aj] : [];
      });
      // mantém o mesmo PU que o usuário viu na simulação
      await api.confirmarResgate({ ...ent, pu: plano.pu.pu, ajustes });
      setPlano(null); setPosicao(''); setValor('0'); setQuantidade(''); setPu('');
      posicoes.recarregar(); hist.recarregar();
    } catch (x) { setErro(mensagemErro(x)); } finally { setOcupado(false); }
  }
  async function cancelar(op: string) {
    const motivo = window.prompt('Motivo do cancelamento (mínimo 3 caracteres):');
    if (!motivo) return;
    setErro('');
    try { await api.cancelarResgate(op, motivo); posicoes.recarregar(); hist.recarregar(); } catch (x) { setErro(mensagemErro(x)); }
  }

  const grupos = new Map<string, LinhaResgate[]>();
  hist.dados?.forEach((l) => grupos.set(l.operacaoId, [...(grupos.get(l.operacaoId) ?? []), l]));
  const soma = (ls: LinhaResgate[], k: 'valorBruto' | 'ir' | 'iof' | 'taxaCustodia' | 'valorLiquido') => ls.reduce((s, l) => s + Number(l[k]), 0);

  const totalLiquido = plano ? plano.itens.reduce((s, i) => s + liquidoLinha(i, edicao[i.aplicacaoId] ?? i), 0) : 0;
  const campoEd = (i: ItemPlano, k: 'ir' | 'iof' | 'taxaCustodia') => (
    <input className="mini" inputMode="decimal" aria-label={`${k} do lote de ${dataBR(i.dataAplicacao)}`} value={edicao[i.aplicacaoId]?.[k] ?? ''}
      onChange={(e) => setEdicao((x) => ({ ...x, [i.aplicacaoId]: { ...(x[i.aplicacaoId] ?? { ir: i.ir, iof: i.iof, taxaCustodia: i.taxaCustodia }), [k]: e.target.value } }))} />
  );

  return (
    <section>
      <h2>Resgates</h2>
      {pode && (
        <form className="painel-form" onSubmit={simular}>
          <h3>Novo resgate</h3>
          <label className="campo"><span>Ativo (carteira · corretora · título)</span>
            <select value={posicao} onChange={(e) => { setPosicao(e.target.value); setPlano(null); }} required>
              <option value="">{posicoes.dados?.length === 0 ? 'Nenhuma posição aberta' : 'Selecione…'}</option>
              {posicoes.dados?.map((p) => (
                <option key={`${p.carteiraId}|${p.corretoraId}|${p.tituloId}`} value={`${p.carteiraId}|${p.corretoraId}|${p.tituloId}`}>
                  {p.carteira} · {p.corretora} · {p.titulo} (venc. {dataBR(p.vencimento)}) — saldo {num(p.saldo, 4)}
                </option>
              ))}
            </select></label>
          <label className="campo"><span>Data do resgate</span><input type="date" value={data} max={hojeISO()} onChange={(e) => { setData(e.target.value); setPlano(null); }} required /></label>
          <fieldset className="grupo">
            <legend>Como informar o resgate</legend>
            <label className="check"><input type="radio" checked={modo === 'valor'} onChange={() => setModo('valor')} /> Por valor bruto (R$)</label>
            <label className="check"><input type="radio" checked={modo === 'quantidade'} onChange={() => setModo('quantidade')} /> Por quantidade de títulos</label>
          </fieldset>
          {modo === 'valor'
            ? <label className="campo"><span>Valor bruto a resgatar (R$) — informe 0 para resgatar tudo</span><input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} required /></label>
            : <label className="campo"><span>Quantidade de títulos a resgatar</span><input inputMode="decimal" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} required /></label>}
          <label className="campo"><span>PU de resgate (opcional) — em branco, usa o PU do Tesouro na data</span><input inputMode="decimal" value={pu} onChange={(e) => setPu(e.target.value)} placeholder="Ex.: 15.098,00" /></label>
          <Aviso erro={!plano ? erro : ''} />
          <div className="botoes"><button disabled={ocupado || !pos}>{ocupado ? 'Calculando…' : 'Simular resgate'}</button></div>
        </form>
      )}

      {plano && (
        <div className="painel-form larga">
          <h3>Simulação</h3>
          <p className="suave">
            PU usado: <strong>R$ {num(plano.pu.pu, 2)}</strong> ({plano.pu.origem === 'tesouro' ? `Tesouro, data-base ${dataBR(plano.pu.dataBase)}` : 'informado por você'}).
            O resgate consome os lotes do mais antigo para o mais novo. IOF e IR são calculados por lote; ajuste os valores abaixo se o seu extrato mostrar centavos diferentes, e informe a taxa de custódia se ela foi descontada.
          </p>
          <div className="rolagem">
            <table>
              <thead><tr><th>Lote (aplicação)</th><th className="n">Dias</th><th className="n">Qtd.</th><th className="n">Bruto</th><th className="n">Custo</th><th className="n">Rendimento</th><th className="n">IOF</th><th className="n">IR</th><th className="n">Custódia</th><th className="n">Líquido</th></tr></thead>
              <tbody>
                {plano.itens.map((i) => (
                  <tr key={i.aplicacaoId}>
                    <td>{dataBR(i.dataAplicacao)}</td><td className="n">{i.dias}</td><td className="n">{num(i.quantidade, 4)}</td>
                    <td className="n">{num(i.valorBruto, 2)}</td><td className="n">{num(i.custoAplicado, 2)}</td><td className="n">{num(i.rendimento, 2)}</td>
                    <td className="n">{campoEd(i, 'iof')}<br /><span className="suave">alíq. {i.aliquotaIOF}%</span></td>
                    <td className="n">{campoEd(i, 'ir')}<br /><span className="suave">alíq. {i.aliquotaIR}%</span></td>
                    <td className="n">{campoEd(i, 'taxaCustodia')}</td>
                    <td className="n">{liquidoLinha(i, edicao[i.aplicacaoId] ?? i).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                  </tr>
                ))}
                <tr className="total"><td colSpan={2}>Total</td><td className="n">{num(plano.totais.quantidade, 4)}</td><td className="n">{num(plano.totais.valorBruto, 2)}</td><td className="n">{num(plano.totais.custoAplicado, 2)}</td><td className="n">{num(plano.totais.rendimento, 2)}</td><td colSpan={3} /><td className="n">{totalLiquido.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td></tr>
              </tbody>
            </table>
          </div>
          <Aviso erro={erro} />
          <div className="botoes"><button onClick={confirmar} disabled={ocupado}>Confirmar resgate</button><button className="secundario" onClick={() => setPlano(null)}>Descartar</button></div>
        </div>
      )}

      <h3>Resgates realizados</h3>
      <label className="check"><input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} /> Mostrar resgates cancelados</label>
      {!pode && <Aviso erro={erro} />}
      <Aviso erro={hist.erro} />
      <div className="rolagem">
        <table>
          <thead><tr><th>Data</th><th>Carteira · corretora</th><th>Título / lote</th><th className="n">Qtd.</th><th className="n">Valor resgatado (bruto)</th><th className="n">IOF</th><th className="n">IR debitado</th><th className="n">Custódia</th><th className="n">Líquido</th><th>Situação</th><th /></tr></thead>
          <tbody>
            {[...grupos.entries()].map(([op, ls]) => {
              const h = ls[0]!;
              const cancelado = h.status === 'CANCELADA';
              return [
                <tr key={op} className={`grupo-linha ${cancelado ? 'cancelado' : ''}`}>
                  <td>{dataBR(h.dataResgate)}</td><td>{h.carteira} · {h.corretora}</td><td>{h.titulo}<br /><span className="suave">venc. {dataBR(h.vencimento)}</span></td>
                  <td className="n">{num(ls.reduce((s, l) => s + Number(l.quantidade), 0), 4)}</td>
                  <td className="n">{num(soma(ls, 'valorBruto'), 2)}</td><td className="n">{num(soma(ls, 'iof'), 2)}</td><td className="n">{num(soma(ls, 'ir'), 2)}</td>
                  <td className="n">{num(soma(ls, 'taxaCustodia'), 2)}</td><td className="n"><strong>{num(soma(ls, 'valorLiquido'), 2)}</strong></td>
                  <td>{cancelado ? <span title={h.motivoCancelamento ?? ''}>Cancelado</span> : 'Ativo'}</td>
                  <td>{!cancelado && podeCancelar(usuario.permissoes, usuario.id, h.criadoPor) && <button className="secundario" onClick={() => cancelar(op)}>Cancelar</button>}</td>
                </tr>,
                ...(ls.length > 1 ? ls.map((l) => (
                  <tr key={l.id} className={`detalhe ${cancelado ? 'cancelado' : ''}`}>
                    <td /><td /><td className="suave">lote de {dataBR(l.dataAplicacao)}</td><td className="n">{num(l.quantidade, 4)}</td>
                    <td className="n">{num(l.valorBruto, 2)}</td><td className="n">{num(l.iof, 2)}</td><td className="n">{num(l.ir, 2)}</td><td className="n">{num(l.taxaCustodia, 2)}</td><td className="n">{num(l.valorLiquido, 2)}</td><td /><td />
                  </tr>
                )) : []),
              ];
            })}
            {grupos.size === 0 && <tr><td colSpan={11} className="vazio">Nenhum resgate registrado.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
