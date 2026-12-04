import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, mensagemErro, type SugestaoPreco, type Usuario } from '../api';
import { Aviso, dataBR, hojeISO, num, paraApi, podeCancelar, ROTULO_IDX, useCarga } from './comum';

const vazio = { carteiraId: '', corretoraId: '', tituloId: '', dataAplicacao: hojeISO(), valorAplicado: '', quantidade: '', taxaContratada: '' };

export default function Aplicacoes({ usuario }: { usuario: Usuario }) {
  const [todas, setTodas] = useState(false);
  const buscar = useCallback(() => api.aplicacoes(todas), [todas]);
  const lista = useCarga(buscar);
  const carteiras = useCarga(api.carteiras);
  const corretoras = useCarga(api.corretoras);
  const buscarTitulos = useCallback(() => api.titulos(true), []);
  const titulos = useCarga(buscarTitulos);

  const [aberto, setAberto] = useState(false);
  const [f, setF] = useState(vazio);
  const [sug, setSug] = useState<SugestaoPreco>(null);
  const [erroAcao, setErroAcao] = useState('');
  const pode = usuario.permissoes.includes('lancamentos:criar');

  useEffect(() => {
    setSug(null);
    if (!f.tituloId || !f.dataAplicacao) return;
    api.sugestaoPreco(Number(f.tituloId), f.dataAplicacao).then(setSug).catch(() => setSug(null));
  }, [f.tituloId, f.dataAplicacao]);

  const set = (k: keyof typeof vazio) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const qtdSugerida = () => {
    const v = Number(paraApi(f.valorAplicado)); const pu = Number(sug?.puCompra);
    return v > 0 && pu > 0 ? (v / pu).toFixed(4) : '';
  };

  async function criar(e: FormEvent) {
    e.preventDefault(); setErroAcao('');
    try {
      await api.criarAplicacao({
        carteiraId: Number(f.carteiraId), corretoraId: Number(f.corretoraId), tituloId: Number(f.tituloId),
        dataAplicacao: f.dataAplicacao, valorAplicado: paraApi(f.valorAplicado), quantidade: paraApi(f.quantidade),
        taxaContratada: f.taxaContratada ? paraApi(f.taxaContratada) : null,
      });
      setF({ ...vazio, carteiraId: f.carteiraId, corretoraId: f.corretoraId }); setAberto(false); lista.recarregar();
    } catch (x) { setErroAcao(mensagemErro(x)); }
  }
  async function cancelar(id: number) {
    const motivo = window.prompt('Motivo do cancelamento (mínimo 3 caracteres):');
    if (!motivo) return;
    setErroAcao('');
    try { await api.cancelarAplicacao(id, motivo); lista.recarregar(); } catch (x) { setErroAcao(mensagemErro(x)); }
  }

  const cartAtivas = carteiras.dados?.filter((c) => c.ativa) ?? [];
  const corrAtivas = corretoras.dados?.filter((c) => c.ativa) ?? [];

  return (
    <section>
      <h2>Aplicações</h2>
      {pode && !aberto && <button onClick={() => setAberto(true)} disabled={!cartAtivas.length}>Nova aplicação</button>}
      {pode && !cartAtivas.length && carteiras.dados && <p className="suave">Você ainda não tem carteira disponível. Peça ao administrador para vincular uma carteira ao seu usuário.</p>}

      {aberto && (
        <form className="painel-form" onSubmit={criar}>
          <h3>Nova aplicação</h3>
          <label className="campo"><span>Carteira</span>
            <select value={f.carteiraId} onChange={(e) => set('carteiraId')(e.target.value)} required>
              <option value="">Selecione…</option>{cartAtivas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select></label>
          <label className="campo"><span>Corretora</span>
            <select value={f.corretoraId} onChange={(e) => set('corretoraId')(e.target.value)} required>
              <option value="">Selecione…</option>{corrAtivas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select></label>
          <label className="campo"><span>Título</span>
            <select value={f.tituloId} onChange={(e) => set('tituloId')(e.target.value)} required>
              <option value="">Selecione…</option>
              {titulos.dados?.map((t) => <option key={t.id} value={t.id}>{t.nomeTesouro} — venc. {dataBR(t.vencimento)}</option>)}
            </select></label>
          <label className="campo"><span>Data da aplicação</span>
            <input type="date" value={f.dataAplicacao} max={hojeISO()} onChange={(e) => set('dataAplicacao')(e.target.value)} required /></label>
          {sug && (
            <p className="suave dica">
              Tesouro em {dataBR(sug.dataBase)}: taxa de compra <strong>{num(sug.taxaCompra, 2)}% a.a.</strong>, PU <strong>R$ {num(sug.puCompra, 2)}</strong>.
              {' '}<button type="button" className="link" onClick={() => sug.taxaCompra && set('taxaContratada')(sug.taxaCompra)}>Usar esta taxa</button>
              {qtdSugerida() && <> · <button type="button" className="link" onClick={() => set('quantidade')(qtdSugerida())}>Calcular quantidade ({qtdSugerida()})</button></>}
              <br />Confira com o extrato da corretora ou da B3: a taxa e o PU da sua operação podem diferir.
            </p>
          )}
          <label className="campo"><span>Valor aplicado (R$)</span>
            <input inputMode="decimal" value={f.valorAplicado} onChange={(e) => set('valorAplicado')(e.target.value)} required placeholder="14.000,00" /></label>
          <label className="campo"><span>Quantidade de títulos</span>
            <input inputMode="decimal" value={f.quantidade} onChange={(e) => set('quantidade')(e.target.value)} required placeholder="0,93" /></label>
          <label className="campo"><span>Taxa contratada (% a.a., opcional)</span>
            <input inputMode="decimal" value={f.taxaContratada} onChange={(e) => set('taxaContratada')(e.target.value)} /></label>
          <Aviso erro={erroAcao || carteiras.erro || corretoras.erro || titulos.erro} />
          {titulos.dados?.length === 0 && <p className="erro">Nenhum título cadastrado. Importe os dados do Tesouro na aba “Títulos e mercado”.</p>}
          <div className="botoes"><button>Registrar aplicação</button><button type="button" className="secundario" onClick={() => setAberto(false)}>Cancelar</button></div>
        </form>
      )}

      <label className="check"><input type="checkbox" checked={todas} onChange={(e) => setTodas(e.target.checked)} /> Mostrar aplicações canceladas</label>
      {!aberto && <Aviso erro={erroAcao} />}
      <Aviso erro={lista.erro} />
      <div className="rolagem">
        <table>
          <thead><tr><th>Data</th><th>Carteira</th><th>Corretora</th><th>Título</th><th>Característica</th><th className="n">Qtd.</th><th className="n">PU (R$)</th><th className="n">Valor aplicado (R$)</th><th className="n">Taxa (% a.a.)</th><th className="n">Saldo (qtd.)</th><th>Situação</th><th /></tr></thead>
          <tbody>
            {lista.dados?.map((a) => (
              <tr key={a.id} className={a.status === 'CANCELADA' ? 'cancelado' : undefined}>
                <td>{dataBR(a.dataAplicacao)}</td><td>{a.carteira}</td><td>{a.corretora}</td>
                <td>{a.titulo}<br /><span className="suave">venc. {dataBR(a.vencimento)}</span></td>
                <td>{ROTULO_IDX[a.indexador]}{a.pagaJurosSemestrais ? ', juros semestrais' : ''}</td>
                <td className="n">{num(a.quantidade, 4)}</td><td className="n">{num(a.puCompra, 2)}</td><td className="n">{num(a.valorAplicado, 2)}</td>
                <td className="n">{a.taxaContratada ? num(a.taxaContratada, 2) : '—'}</td><td className="n">{num(a.saldoQuantidade, 4)}</td>
                <td>{a.status === 'ATIVA' ? (Number(a.saldoQuantidade) === 0 ? 'Resgatada' : 'Ativa') : <span title={a.motivoCancelamento ?? ''}>Cancelada</span>}</td>
                <td>{a.status === 'ATIVA' && podeCancelar(usuario.permissoes, usuario.id, a.criadoPor) && <button className="secundario" onClick={() => cancelar(a.id)}>Cancelar</button>}</td>
              </tr>
            ))}
            {lista.dados?.length === 0 && <tr><td colSpan={12} className="vazio">Nenhuma aplicação registrada.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
