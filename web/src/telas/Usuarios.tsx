import { useState, type FormEvent } from 'react';
import { api, mensagemErro, type Carteira, type Perfil, type UsuarioAdm } from '../api';
import { Aviso, useCarga } from './comum';

const PERFIS: { valor: Perfil; rotulo: string; ajuda: string }[] = [
  { valor: 'admin', rotulo: 'Administrador', ajuda: 'Acesso total, vê todas as carteiras' },
  { valor: 'gestor', rotulo: 'Gestor', ajuda: 'Cadastros, lançamentos e importações nas suas carteiras' },
  { valor: 'operador', rotulo: 'Operador', ajuda: 'Lança aplicações e resgates nas suas carteiras' },
  { valor: 'consulta', rotulo: 'Consulta (cliente)', ajuda: 'Apenas visualiza as suas carteiras' },
];
const rotuloPerfil = (p: Perfil) => PERFIS.find((x) => x.valor === p)!.rotulo;

function SeletorCarteiras(props: { todas: Carteira[]; marcadas: number[]; aoMudar: (ids: number[]) => void }) {
  if (!props.todas.length) return <p className="suave">Nenhuma carteira criada ainda.</p>;
  return (
    <fieldset className="grupo">
      <legend>Carteiras com acesso</legend>
      {props.todas.map((c) => (
        <label key={c.id} className="check">
          <input type="checkbox" checked={props.marcadas.includes(c.id)}
            onChange={(e) => props.aoMudar(e.target.checked ? [...props.marcadas, c.id] : props.marcadas.filter((i) => i !== c.id))} />
          {c.nome}
        </label>
      ))}
    </fieldset>
  );
}

export default function Usuarios({ euId }: { euId: number }) {
  const u = useCarga(api.usuarios);
  const c = useCarga(api.carteiras);
  const [erroAcao, setErroAcao] = useState('');
  const [criando, setCriando] = useState(false);
  const [novo, setNovo] = useState({ nome: '', email: '', perfil: 'operador' as Perfil, senhaProvisoria: '', carteiras: [] as number[] });
  const [edit, setEdit] = useState<(UsuarioAdm & { novaSenha: string }) | null>(null);

  async function acao(fn: () => Promise<unknown>, depois?: () => void) {
    setErroAcao('');
    try { await fn(); depois?.(); u.recarregar(); } catch (e) { setErroAcao(mensagemErro(e)); }
  }
  const criar = (e: FormEvent) => {
    e.preventDefault();
    void acao(() => api.criarUsuario(novo), () => { setCriando(false); setNovo({ nome: '', email: '', perfil: 'operador', senhaProvisoria: '', carteiras: [] }); });
  };
  const salvar = (e: FormEvent) => {
    e.preventDefault();
    if (!edit) return;
    void acao(() => api.alterarUsuario(edit.id, {
      nome: edit.nome, perfil: edit.perfil, ativo: edit.ativo, carteiras: edit.carteiras,
      ...(edit.novaSenha ? { novaSenhaProvisoria: edit.novaSenha } : {}),
    }), () => setEdit(null));
  };
  const nomesCarteiras = (ids: number[]) =>
    ids.length ? ids.map((i) => c.dados?.find((x) => x.id === i)?.nome ?? `#${i}`).join(', ') : '—';

  return (
    <section>
      <h2>Usuários</h2>
      <Aviso erro={erroAcao || u.erro || c.erro} />
      {!criando && !edit && <button onClick={() => setCriando(true)}>Novo usuário</button>}

      {criando && (
        <form className="painel-form" onSubmit={criar}>
          <h3>Novo usuário</h3>
          <label className="campo"><span>Nome</span><input value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} required minLength={2} /></label>
          <label className="campo"><span>E-mail (usado para entrar)</span><input value={novo.email} onChange={(e) => setNovo({ ...novo, email: e.target.value })} required /></label>
          <label className="campo"><span>Perfil</span>
            <select value={novo.perfil} onChange={(e) => setNovo({ ...novo, perfil: e.target.value as Perfil })}>
              {PERFIS.map((p) => <option key={p.valor} value={p.valor}>{p.rotulo} — {p.ajuda}</option>)}
            </select>
          </label>
          <label className="campo"><span>Senha provisória (mínimo 10 caracteres; será trocada no primeiro acesso)</span>
            <input type="password" value={novo.senhaProvisoria} onChange={(e) => setNovo({ ...novo, senhaProvisoria: e.target.value })} required minLength={10} autoComplete="new-password" /></label>
          {novo.perfil !== 'admin' && <SeletorCarteiras todas={c.dados ?? []} marcadas={novo.carteiras} aoMudar={(ids) => setNovo({ ...novo, carteiras: ids })} />}
          <div className="botoes"><button>Criar usuário</button><button type="button" className="secundario" onClick={() => setCriando(false)}>Cancelar</button></div>
        </form>
      )}

      {edit && (
        <form className="painel-form" onSubmit={salvar}>
          <h3>Editar {edit.email}</h3>
          <label className="campo"><span>Nome</span><input value={edit.nome} onChange={(e) => setEdit({ ...edit, nome: e.target.value })} required minLength={2} /></label>
          <label className="campo"><span>Perfil</span>
            <select value={edit.perfil} disabled={edit.id === euId} onChange={(e) => setEdit({ ...edit, perfil: e.target.value as Perfil })}>
              {PERFIS.map((p) => <option key={p.valor} value={p.valor}>{p.rotulo} — {p.ajuda}</option>)}
            </select>
          </label>
          <label className="check"><input type="checkbox" checked={edit.ativo} disabled={edit.id === euId} onChange={(e) => setEdit({ ...edit, ativo: e.target.checked })} /> Usuário ativo</label>
          {edit.perfil !== 'admin' && <SeletorCarteiras todas={c.dados ?? []} marcadas={edit.carteiras} aoMudar={(ids) => setEdit({ ...edit, carteiras: ids })} />}
          <label className="campo"><span>Redefinir senha (deixe em branco para manter; o usuário terá de trocá-la ao entrar)</span>
            <input type="password" value={edit.novaSenha} onChange={(e) => setEdit({ ...edit, novaSenha: e.target.value })} minLength={10} autoComplete="new-password" /></label>
          <div className="botoes">
            <button>Salvar alterações</button>
            <button type="button" className="secundario" onClick={() => setEdit(null)}>Cancelar</button>
            {edit.bloqueadoAte && new Date(edit.bloqueadoAte) > new Date() &&
              <button type="button" className="secundario" onClick={() => acao(() => api.alterarUsuario(edit.id, { desbloquear: true }), () => setEdit(null))}>Desbloquear acesso</button>}
          </div>
        </form>
      )}

      <div className="rolagem">
        <table>
          <thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Carteiras</th><th>Situação</th><th /></tr></thead>
          <tbody>
            {u.dados?.map((x) => (
              <tr key={x.id}>
                <td>{x.nome}</td><td>{x.email}</td><td>{rotuloPerfil(x.perfil)}</td>
                <td>{x.perfil === 'admin' ? 'Todas' : nomesCarteiras(x.carteiras)}</td>
                <td>{x.ativo ? (x.trocarSenha ? 'Ativo (senha provisória)' : 'Ativo') : 'Inativo'}</td>
                <td><button className="secundario" onClick={() => { setCriando(false); setEdit({ ...x, novaSenha: '' }); }}>Editar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
