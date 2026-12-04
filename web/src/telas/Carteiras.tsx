import { useState, type FormEvent } from 'react';
import { api, mensagemErro, type Carteira, type Usuario } from '../api';
import { Aviso, useCarga } from './comum';

export default function Carteiras({ usuario }: { usuario: Usuario }) {
  const { dados, erro, recarregar } = useCarga(api.carteiras);
  const [nome, setNome] = useState('');
  const [titular, setTitular] = useState('');
  const [editando, setEditando] = useState<Carteira | null>(null);
  const [erroAcao, setErroAcao] = useState('');
  const pode = usuario.permissoes.includes('carteiras:gerir');

  async function acao(fn: () => Promise<unknown>) {
    setErroAcao('');
    try { await fn(); recarregar(); } catch (e) { setErroAcao(mensagemErro(e)); }
  }
  const criar = (e: FormEvent) => {
    e.preventDefault();
    void acao(async () => { await api.criarCarteira({ nome, titular: titular || undefined }); setNome(''); setTitular(''); });
  };
  const salvar = (e: FormEvent) => {
    e.preventDefault();
    if (!editando) return;
    void acao(async () => { await api.alterarCarteira(editando.id, { nome: editando.nome, titular: editando.titular || null }); setEditando(null); });
  };

  return (
    <section>
      <h2>Carteiras</h2>
      <p className="suave">Cada carteira pertence a uma pessoa. {usuario.perfil === 'admin' ? 'Quem tem acesso a cada carteira é definido na tela de Usuários.' : 'Você vê apenas as carteiras vinculadas ao seu usuário.'}</p>
      {pode && (
        <form className="linha-form" onSubmit={criar}>
          <label className="campo"><span>Nome da carteira</span><input value={nome} onChange={(e) => setNome(e.target.value)} required minLength={2} /></label>
          <label className="campo"><span>Titular (pessoa)</span><input value={titular} onChange={(e) => setTitular(e.target.value)} /></label>
          <button>Criar carteira</button>
        </form>
      )}
      <Aviso erro={erroAcao || erro} />
      <div className="rolagem">
        <table>
          <thead><tr><th>Carteira</th><th>Titular</th><th>Situação</th>{pode && <th />}</tr></thead>
          <tbody>
            {dados?.map((c) => editando?.id === c.id ? (
              <tr key={c.id}>
                <td colSpan={4}>
                  <form className="linha-form" onSubmit={salvar}>
                    <label className="campo"><span>Nome</span><input value={editando.nome} onChange={(e) => setEditando({ ...editando, nome: e.target.value })} required minLength={2} /></label>
                    <label className="campo"><span>Titular</span><input value={editando.titular ?? ''} onChange={(e) => setEditando({ ...editando, titular: e.target.value })} /></label>
                    <button>Salvar</button>
                    <button type="button" className="secundario" onClick={() => setEditando(null)}>Cancelar</button>
                  </form>
                </td>
              </tr>
            ) : (
              <tr key={c.id}>
                <td>{c.nome}</td><td>{c.titular ?? '—'}</td><td>{c.ativa ? 'Ativa' : 'Inativa'}</td>
                {pode && (
                  <td className="botoes">
                    <button className="secundario" onClick={() => setEditando(c)}>Editar</button>
                    <button className="secundario" onClick={() => acao(() => api.alterarCarteira(c.id, { ativa: !c.ativa }))}>{c.ativa ? 'Desativar' : 'Reativar'}</button>
                  </td>
                )}
              </tr>
            ))}
            {dados?.length === 0 && <tr><td colSpan={4} className="vazio">Nenhuma carteira disponível para o seu usuário.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
