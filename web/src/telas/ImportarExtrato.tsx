import { useCallback, useState, type FormEvent } from 'react';
import { api, mensagemErro, type AnaliseExtrato, type LinhaExtrato, type TipoLinhaExtrato, type Usuario } from '../api';
import { Aviso, dataBR, num, useCarga } from './comum';

const ROTULO: Record<TipoLinhaExtrato, string> = { aplicacao: 'Aplicação', resgate: 'Resgate', juros: 'Juros', ignorar: 'Ignorar' };

export default function ImportarExtrato({ usuario: _ }: { usuario?: Usuario }) {
  const carteiras = useCarga(api.carteiras);
  const corretoras = useCarga(api.corretoras);
  const buscarTitulos = useCallback(() => api.titulos(true), []);
  const titulos = useCarga(buscarTitulos);

  const [carteiraId, setCarteiraId] = useState('');
  const [corretoraId, setCorretoraId] = useState('');
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [analise, setAnalise] = useState<AnaliseExtrato | null>(null);
  const [linhas, setLinhas] = useState<LinhaExtrato[]>([]);
  const [verIgnoradas, setVerIgnoradas] = useState(false);
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function analisar(e: FormEvent) {
    e.preventDefault(); setErro(''); setOk(''); setAnalise(null);
    if (!arquivo) return;
    const fd = new FormData();
    fd.append('carteiraId', carteiraId); fd.append('corretoraId', corretoraId); fd.append('file', arquivo); // campos antes do arquivo
    setOcupado(true);
    try { const a = await api.analisarExtrato(fd); setAnalise(a); setLinhas(a.linhas); }
    catch (x) { setErro(mensagemErro(x)); } finally { setOcupado(false); }
  }
  const muda = (n: number, f: (l: LinhaExtrato) => Partial<LinhaExtrato>) => setLinhas((ls) => ls.map((l) => (l.n === n ? { ...l, ...f(l) } : l)));
  const completa = (l: LinhaExtrato) => l.tipo !== 'ignorar' && !!l.tituloId && !!l.corretoraId && !!l.data;
  const selecionadas = linhas.filter((l) => l.selecionada && completa(l));

  async function importar() {
    if (!analise) return;
    setErro(''); setOcupado(true);
    try {
      const r = await api.confirmarExtrato({ carteiraId: Number(carteiraId), arquivo: analise.arquivo, linhas: selecionadas.map((l) => ({
        n: l.n, data: l.data, tipo: l.tipo, tituloId: l.tituloId, corretoraId: l.corretoraId, quantidade: l.quantidade, pu: l.pu, valor: l.valor })) });
      setOk(`Importado: ${r.criados.aplicacoes} aplicação(ões), ${r.criados.resgates} resgate(s) e ${r.criados.juros} recebimento(s) de juros. Confira nas abas Aplicações, Resgates e Juros semestrais.`);
      setAnalise(null); setLinhas([]); setArquivo(null);
    } catch (x) { setErro(mensagemErro(x)); } finally { setOcupado(false); }
  }

  const visiveis = linhas.filter((l) => verIgnoradas || l.tipo !== 'ignorar');
  const cartAtivas = carteiras.dados?.filter((c) => c.ativa) ?? [];

  return (
    <section>
      <h2>Importar extrato da B3</h2>
      <p className="suave">
        Baixe a <strong>movimentação</strong> na Área do Investidor da B3 (Excel) e envie aqui. Você confere cada linha antes de gravar: nada é lançado sem a sua confirmação.
        Resgates são divididos por lote (mais antigo primeiro), com IOF e IR calculados; confira os valores depois e ajuste pelo extrato da corretora se precisar.
        Importe as compras antigas primeiro: um resgate precisa de saldo.
      </p>
      <form className="painel-form" onSubmit={analisar}>
        <label className="campo"><span>Carteira que receberá os lançamentos</span>
          <select value={carteiraId} onChange={(e) => setCarteiraId(e.target.value)} required>
            <option value="">Selecione…</option>{cartAtivas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
        <label className="campo"><span>Corretora padrão (usada quando a instituição do arquivo não for reconhecida)</span>
          <select value={corretoraId} onChange={(e) => setCorretoraId(e.target.value)}>
            <option value="">Nenhuma</option>{corretoras.dados?.filter((c) => c.ativa).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
        <label className="campo"><span>Arquivo (.xlsx ou .csv, até 5 MB)</span>
          <input type="file" accept=".xlsx,.csv,.txt" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} required /></label>
        <Aviso erro={!analise ? erro : ''} />
        {ok && <p className="ok" role="status">{ok}</p>}
        <div className="botoes"><button disabled={ocupado || !arquivo || !carteiraId}>{ocupado && !analise ? 'Lendo arquivo…' : 'Analisar arquivo'}</button></div>
      </form>

      {analise && (
        <>
          <div className="resumo-import">
            <span><strong>{analise.resumo.total}</strong> linhas lidas de {analise.arquivo}</span>
            <span>{analise.resumo.aplicacoes} aplicação(ões)</span><span>{analise.resumo.resgates} resgate(s)</span><span>{analise.resumo.juros} juros</span>
            <span>{analise.resumo.ignoradas} ignorada(s)</span><span>{analise.resumo.duplicadas} já lançada(s)</span>
          </div>
          <label className="check"><input type="checkbox" checked={verIgnoradas} onChange={(e) => setVerIgnoradas(e.target.checked)} /> Mostrar linhas ignoradas (outros produtos e movimentações não reconhecidas)</label>
          <div className="rolagem">
            <table className="compacta">
              <thead><tr><th>Importar</th><th>Linha</th><th>Data</th><th>Produto / movimentação</th><th>Tipo</th><th>Título</th><th>Corretora</th><th className="n">Qtd.</th><th className="n">PU</th><th className="n">Valor</th><th>Observações</th></tr></thead>
              <tbody>
                {visiveis.map((l) => (
                  <tr key={l.n} className={l.tipo === 'ignorar' ? 'ignorada' : undefined}>
                    <td><input type="checkbox" aria-label={`Importar linha ${l.n}`} checked={l.selecionada && completa(l)} disabled={!completa(l)} onChange={(e) => muda(l.n, () => ({ selecionada: e.target.checked }))} /></td>
                    <td>{l.n}</td><td>{l.data ? dataBR(l.data) : '—'}</td>
                    <td>{l.produto}<br /><span className="suave">{l.movimentacao || l.entradaSaida || '—'}{l.instituicao ? ` · ${l.instituicao}` : ''}</span></td>
                    <td><select aria-label={`Tipo da linha ${l.n}`} value={l.tipo} onChange={(e) => muda(l.n, () => ({ tipo: e.target.value as TipoLinhaExtrato, selecionada: false }))}>
                      {(Object.keys(ROTULO) as TipoLinhaExtrato[]).map((t) => <option key={t} value={t}>{ROTULO[t]}</option>)}</select></td>
                    <td>{l.tipo === 'ignorar' ? '—' : (
                      <select aria-label={`Título da linha ${l.n}`} value={l.tituloId ?? ''} onChange={(e) => muda(l.n, () => ({ tituloId: e.target.value ? Number(e.target.value) : null }))}>
                        <option value="">Escolha…</option>
                        {(l.candidatos.length ? l.candidatos : (titulos.dados ?? []).map((t) => ({ id: t.id, rotulo: `${t.nomeTesouro} — venc. ${dataBR(t.vencimento)}` }))).map((c) => <option key={c.id} value={c.id}>{c.rotulo}</option>)}
                      </select>)}</td>
                    <td>{l.tipo === 'ignorar' ? '—' : (
                      <select aria-label={`Corretora da linha ${l.n}`} value={l.corretoraId ?? ''} onChange={(e) => muda(l.n, () => ({ corretoraId: e.target.value ? Number(e.target.value) : null }))}>
                        <option value="">Escolha…</option>{corretoras.dados?.filter((c) => c.ativa).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                      </select>)}</td>
                    <td className="n">{l.quantidade ? num(l.quantidade, 4) : '—'}</td><td className="n">{l.pu ? num(l.pu, 2) : '—'}</td><td className="n">{l.valor ? num(l.valor, 2) : '—'}</td>
                    <td className="avisos">{l.avisos.join(' ') || '—'}</td>
                  </tr>
                ))}
                {visiveis.length === 0 && <tr><td colSpan={11} className="vazio">Nenhuma linha do Tesouro Direto encontrada no arquivo.</td></tr>}
              </tbody>
            </table>
          </div>
          <Aviso erro={erro} />
          <div className="botoes">
            <button onClick={importar} disabled={ocupado || selecionadas.length === 0}>{ocupado ? 'Importando…' : `Importar ${selecionadas.length} lançamento(s)`}</button>
            <button className="secundario" onClick={() => { setAnalise(null); setLinhas([]); }}>Descartar</button>
          </div>
          <p className="suave">Ao importar, tudo é gravado de uma vez: se alguma linha não puder ser lançada (por exemplo, resgate sem saldo), nada é gravado e o aviso diz qual linha corrigir.</p>
        </>
      )}
    </section>
  );
}
