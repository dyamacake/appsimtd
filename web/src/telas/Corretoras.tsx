import { useState, type FormEvent } from 'react';
import { api, mensagemErro, type Usuario } from '../api';
import { Aviso, useCarga } from './comum';

export default function Corretoras({ usuario }: { usuario: Usuario }) {
  const { dados, erro, recarregar } = useCarga(api.corretoras);
  const [nome, setNome] = useState('');
  const [erroAcao, setErroAcao] = useState('');
  const pode = usuario.permissoes.includes('catalogo:gerir');

  async function acao(fn: () => Promise<unknown>) {
    setErroAcao('');
    try { await fn(); recarregar(); } catch (e) { setErroAcao(mensagemErro(e)); }
  }
  const criar = (e: FormEvent) => { e.preventDefault(); void acao(async () => { await api.criarCorretora(nome); setNome(''); }); };

  return (
    <section>
      <h2>Corretoras</h2>
      {pode && (
        <form className="linha-form" onSubmit={criar}>
          <label className="campo"><span>Nova corretora</span><input value={nome} onChange={(e) => setNome(e.target.value)} required minLength={2} /></label>
          <button>Adicionar corretora</button>
        </form>
      )}
      <Aviso erro={erroAcao || erro} />
      <div className="rolagem">
        <table>
          <thead><tr><th>Nome</th><th>Situação</th>{pode && <th />}</tr></thead>
          <tbody>
            {dados?.map((c) => (
              <tr key={c.id}>
                <td>{c.nome}</td><td>{c.ativa ? 'Ativa' : 'Inativa'}</td>
                {pode && <td><button className="secundario" onClick={() => acao(() => api.alterarCorretora(c.id, { ativa: !c.ativa }))}>{c.ativa ? 'Desativar' : 'Reativar'}</button></td>}
              </tr>
            ))}
            {dados?.length === 0 && <tr><td colSpan={3} className="vazio">Nenhuma corretora cadastrada.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
