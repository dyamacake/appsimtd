import { useCallback, useEffect, useState } from 'react';
import { mensagemErro } from '../api';

export const dataBR = (iso: string | null | undefined) =>
  iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—';
export const num = (v: string | number | null | undefined, casas: number) =>
  v == null || v === '' ? '—' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
export const dataHoraBR = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR') : '—');

/** Carrega dados da API e permite recarregar. */
export function useCarga<T>(buscar: () => Promise<T>) {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState('');
  const recarregar = useCallback(() => {
    buscar().then((d) => { setDados(d); setErro(''); }).catch((e) => setErro(mensagemErro(e)));
  }, [buscar]);
  useEffect(recarregar, [recarregar]);
  return { dados, erro, recarregar };
}

export function Aviso({ erro }: { erro: string }) {
  return erro ? <p className="erro" role="alert">{erro}</p> : null;
}

/** "1.234,56" -> "1234.56"; "1234.56" permanece. */
export const paraApi = (v: string) => {
  const t = v.trim();
  return t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
};
export const hojeISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
export const ROTULO_IDX = { SELIC: 'Selic', PRE: 'Prefixado', IPCA: 'IPCA+' } as const;

/** Pode cancelar? Gestor/admin qualquer lançamento; operador só os próprios. */
export const podeCancelar = (permissoes: string[], usuarioId: number, criadoPor: number) =>
  permissoes.includes('lancamentos:editar_todos') || (permissoes.includes('lancamentos:editar_proprios') && criadoPor === usuarioId);

/** "+0,30%" / "−1,20%" — o sinal acompanha a cor, que não é o único indicador. */
export const pct = (v: number | null | undefined, casas = 2) =>
  v === null || v === undefined ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
export const sinal = (v: number | string | null | undefined) => (v === null || v === undefined ? '' : Number(v) > 0 ? 'positivo' : Number(v) < 0 ? 'negativo' : '');
export const moeda = (v: string | number | null | undefined) => (v === null || v === undefined ? '—' : `R$ ${num(v, 2)}`);
