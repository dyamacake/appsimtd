import type { Perfil } from '../db/schema.js';

export type Permissao =
  | 'usuarios:gerir'
  | 'carteiras:gerir'
  | 'catalogo:gerir'          // corretoras e títulos
  | 'lancamentos:criar'       // aplicações, resgates, cupons
  | 'lancamentos:editar_todos'
  | 'lancamentos:editar_proprios'
  | 'dados:ler'               // dashboards e relatórios (das carteiras acessíveis)
  | 'auditoria:ler'
  | 'importacao:executar';

const operador: Permissao[] = ['lancamentos:criar', 'lancamentos:editar_proprios', 'dados:ler'];
const gestor: Permissao[] = [
  ...operador, 'lancamentos:editar_todos', 'carteiras:gerir', 'catalogo:gerir', 'auditoria:ler', 'importacao:executar',
];

export const PERMISSOES: Record<Perfil, readonly Permissao[]> = {
  admin: [...gestor, 'usuarios:gerir'],
  gestor,
  operador,
  consulta: ['dados:ler'],
};

export const temPermissao = (perfil: Perfil, p: Permissao) => PERMISSOES[perfil].includes(p);
