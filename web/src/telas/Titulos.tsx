import { useCallback, useEffect, useState } from 'react';
import { api, mensagemErro, type Usuario } from '../api';
import { Aviso, dataBR, dataHoraBR, num, ROTULO_IDX, useCarga } from './comum';


export default function Titulos({ usuario }: { usuario: Usuario }) {
  const [todos, setTodos] = useState(false);
  const [completo, setCompleto] = useState(false);
  const [erroAcao, setErroAcao] = useState('');
  const buscarTitulos = useCallback(() => api.titulos(todos), [todos]);
  const t = useCarga(buscarTitulos);
  const s = useCarga(api.statusImportacao);
  const pode = usuario.permissoes.includes('importacao:executar');

  // enquanto há importação em andamento, acompanha o status
  useEffect(() => {
    if (!s.dados?.emAndamento) return;
    const id = setInterval(() => { s.recarregar(); }, 2500);
    return () => clearInterval(id);
  }, [s.dados?.emAndamento, s.recarregar]); // eslint-disable-line react-hooks/exhaustive-deps
  const emAndamento = s.dados?.emAndamento;
  useEffect(() => { if (emAndamento === false) t.recarregar(); }, [emAndamento]); // eslint-disable-line react-hooks/exhaustive-deps

  async function atualizar() {
    setErroAcao('');
    try { await api.importar('tudo', completo); s.recarregar(); setTimeout(s.recarregar, 800); }
    catch (e) { setErroAcao(mensagemErro(e)); }
  }

  return (
    <section>
      <h2>Títulos e dados de mercado</h2>
      <div className="faixa">
        <span>Preços do Tesouro até <strong>{dataBR(s.dados?.ultimaDataPrecos)}</strong></span>
        <span>Selic até <strong>{dataBR(s.dados?.ultimaDataSelic)}</strong></span>
        {pode && (
          <span className="acoes">
            <label className="check"><input type="checkbox" checked={completo} onChange={(e) => setCompleto(e.target.checked)} /> Reimportar todo o histórico</label>
            <button onClick={atualizar} disabled={!!emAndamento}>{emAndamento ? 'Atualizando…' : 'Atualizar dados agora'}</button>
          </span>
        )}
      </div>
      <Aviso erro={erroAcao || s.erro || t.erro} />

      <label className="check"><input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} /> Incluir títulos já vencidos</label>
      <div className="rolagem">
        <table>
          <thead><tr><th>Título</th><th>Vencimento</th><th>Rentabilidade</th><th>Juros semestrais</th><th className="n">Investir: taxa (% a.a.)</th><th className="n">Investir: PU (R$)</th><th className="n">Resgatar: taxa (% a.a.)</th><th className="n">Resgatar: PU (R$)</th><th>Data-base</th></tr></thead>
          <tbody>
            {t.dados?.map((x) => (
              <tr key={x.id}>
                <td>{x.nomeTesouro}</td><td>{dataBR(x.vencimento)}</td><td>{ROTULO_IDX[x.indexador]}</td>
                <td>{x.pagaJurosSemestrais ? 'Sim' : 'Não'}</td>
                <td className="n">{num(x.taxaCompra, 2)}</td><td className="n">{num(x.puCompra, 2)}</td><td className="n">{num(x.taxaVenda, 2)}</td><td className="n">{num(x.puVenda, 2)}</td><td>{dataBR(x.dataBase)}</td>
              </tr>
            ))}
            {t.dados?.length === 0 && (
              <tr><td colSpan={9} className="vazio">Nenhum título cadastrado ainda.{pode ? ' Clique em “Atualizar dados agora” para importar do Tesouro.' : ' Peça a um gestor para importar os dados.'}</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <h3>Últimas importações</h3>
      <div className="rolagem">
        <table>
          <thead><tr><th>Início</th><th>Fonte</th><th>Origem</th><th>Situação</th><th>Detalhe</th></tr></thead>
          <tbody>
            {s.dados?.ultimas.map((i) => (
              <tr key={i.id}>
                <td>{dataHoraBR(i.iniciadaEm)}</td><td>{i.fonte === 'tesouro' ? 'Tesouro' : 'Selic'}</td><td>{i.origem}</td>
                <td><span className={`selo ${i.status.toLowerCase()}`}>{i.status === 'OK' ? 'Concluída' : i.status === 'ERRO' ? 'Erro' : 'Em andamento'}</span></td>
                <td>{i.mensagem ?? '—'}</td>
              </tr>
            ))}
            {s.dados?.ultimas.length === 0 && <tr><td colSpan={5} className="vazio">Nenhuma importação executada.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
