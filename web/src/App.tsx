import { useEffect, useState, type FormEvent } from 'react';
import { api, mensagemErro, type Usuario } from './api';
import Aplicacoes from './telas/Aplicacoes';
import Carteiras from './telas/Carteiras';
import Corretoras from './telas/Corretoras';
import ImportarExtrato from './telas/ImportarExtrato';
import Juros from './telas/Juros';
import Painel from './telas/Painel';
import Relatorios from './telas/Relatorios';
import Resgates from './telas/Resgates';
import Titulos from './telas/Titulos';
import Usuarios from './telas/Usuarios';

const ROTULO_PERFIL: Record<Usuario['perfil'], string> = {
  admin: 'Administrador', gestor: 'Gestor', operador: 'Operador', consulta: 'Consulta',
};

function Campo(props: { rotulo: string; tipo?: string; valor: string; aoMudar: (v: string) => void; auto?: string }) {
  return (
    <label className="campo">
      <span>{props.rotulo}</span>
      <input type={props.tipo ?? 'text'} value={props.valor} autoComplete={props.auto}
        onChange={(e) => props.aoMudar(e.target.value)} required />
    </label>
  );
}

function Login({ aoEntrar }: { aoEntrar: (u: Usuario) => void }) {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro(''); setEnviando(true);
    try { aoEntrar(await api.entrar(email, senha)); }
    catch (x) { setErro(mensagemErro(x)); }
    finally { setEnviando(false); }
  }

  return (
    <main className="cartao-central">
      <h1>Tesouro Direto</h1>
      <p className="suave">Acompanhamento de carteiras</p>
      <form onSubmit={enviar}>
        <Campo rotulo="E-mail" valor={email} aoMudar={setEmail} auto="username" />
        <Campo rotulo="Senha" tipo="password" valor={senha} aoMudar={setSenha} auto="current-password" />
        {erro && <p className="erro" role="alert">{erro}</p>}
        <button disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </main>
  );
}

function TrocarSenha({ aoConcluir }: { aoConcluir: () => void }) {
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [erro, setErro] = useState('');

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    try { await api.trocarSenha(atual, nova); aoConcluir(); }
    catch (x) { setErro(mensagemErro(x)); }
  }

  return (
    <main className="cartao-central">
      <h1>Defina uma nova senha</h1>
      <p className="suave">É o primeiro acesso desta conta. A nova senha deve ter ao menos 10 caracteres.</p>
      <form onSubmit={enviar}>
        <Campo rotulo="Senha atual" tipo="password" valor={atual} aoMudar={setAtual} auto="current-password" />
        <Campo rotulo="Nova senha" tipo="password" valor={nova} aoMudar={setNova} auto="new-password" />
        {erro && <p className="erro" role="alert">{erro}</p>}
        <button>Salvar nova senha</button>
      </form>
    </main>
  );
}

type Aba = { id: string; rotulo: string; visivel: (u: Usuario) => boolean };
const ABAS: Aba[] = [
  { id: 'painel', rotulo: 'Painel', visivel: (u) => u.permissoes.includes('dados:ler') },
  { id: 'titulos', rotulo: 'Títulos e mercado', visivel: (u) => u.permissoes.includes('dados:ler') },
  { id: 'aplicacoes', rotulo: 'Aplicações', visivel: (u) => u.permissoes.includes('dados:ler') },
  { id: 'resgates', rotulo: 'Resgates', visivel: (u) => u.permissoes.includes('dados:ler') },
  { id: 'juros', rotulo: 'Juros semestrais', visivel: (u) => u.permissoes.includes('dados:ler') },
  { id: 'importar', rotulo: 'Importar extrato B3', visivel: (u) => u.permissoes.includes('lancamentos:criar') },
  { id: 'relatorios', rotulo: 'Relatórios', visivel: (u) => u.permissoes.includes('dados:ler') },
  { id: 'carteiras', rotulo: 'Carteiras', visivel: (u) => u.permissoes.includes('dados:ler') },
  { id: 'corretoras', rotulo: 'Corretoras', visivel: (u) => u.permissoes.includes('dados:ler') },
  { id: 'usuarios', rotulo: 'Usuários', visivel: (u) => u.permissoes.includes('usuarios:gerir') },
];

function Casca({ usuario, aoSair }: { usuario: Usuario; aoSair: () => void }) {
  const abas = ABAS.filter((a) => a.visivel(usuario));
  const [ativa, setAtiva] = useState(abas[0]?.id ?? '');
  return (
    <>
      <header className="topo">
        <strong>Tesouro Direto</strong>
        <nav className="abas" aria-label="Seções">
          {abas.map((a) => (
            <button key={a.id} className={a.id === ativa ? 'aba ativa' : 'aba'} aria-current={a.id === ativa ? 'page' : undefined} onClick={() => setAtiva(a.id)}>{a.rotulo}</button>
          ))}
        </nav>
        <span className="suave usuario">{usuario.nome} · {ROTULO_PERFIL[usuario.perfil]}</span>
        <button className="secundario" onClick={aoSair}>Sair</button>
      </header>
      <main className="conteudo">
        {ativa === 'painel' && <Painel />}
        {ativa === 'importar' && <ImportarExtrato />}
        {ativa === 'relatorios' && <Relatorios />}
        {ativa === 'juros' && <Juros usuario={usuario} />}
        {ativa === 'titulos' && <Titulos usuario={usuario} />}
        {ativa === 'aplicacoes' && <Aplicacoes usuario={usuario} />}
        {ativa === 'resgates' && <Resgates usuario={usuario} />}
        {ativa === 'carteiras' && <Carteiras usuario={usuario} />}
        {ativa === 'corretoras' && <Corretoras usuario={usuario} />}
        {ativa === 'usuarios' && <Usuarios euId={usuario.id} />}
      </main>
    </>
  );
}

export default function App() {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    api.eu().then(setUsuario).catch(() => setUsuario(null)).finally(() => setCarregando(false));
  }, []);

  if (carregando) return <p className="carregando">Carregando…</p>;
  if (!usuario) return <Login aoEntrar={setUsuario} />;
  if (usuario.trocarSenha)
    return <TrocarSenha aoConcluir={() => api.eu().then(setUsuario)} />;
  return <Casca usuario={usuario} aoSair={() => api.sair().then(() => setUsuario(null))} />;
}
