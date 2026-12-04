import { useState } from 'react';
import { api, type Usuario } from '../api';
import { useCarga } from './comum';

const TIPOS = [
  { id: 'completo', rotulo: 'Completo (resumo, posições, aplicações, resgates e juros)' },
  { id: 'posicoes', rotulo: 'Posições e valorização' },
  { id: 'aplicacoes', rotulo: 'Aplicações' },
  { id: 'resgates', rotulo: 'Resgates (IR e IOF por lote)' },
  { id: 'juros', rotulo: 'Juros semestrais' },
] as const;

export default function Relatorios({ usuario: _ }: { usuario?: Usuario }) {
  const [tipo, setTipo] = useState<(typeof TIPOS)[number]['id']>('completo');
  const [carteiraId, setCarteiraId] = useState('');
  const [corretoraId, setCorretoraId] = useState('');
  const [base, setBase] = useState<'resgate' | 'base'>('resgate');
  const carteiras = useCarga(api.carteiras);
  const corretoras = useCarga(api.corretoras);

  const url = (formato: 'xlsx' | 'pdf') => {
    const q = new URLSearchParams({ formato, base });
    if (carteiraId) q.set('carteiraId', carteiraId);
    if (corretoraId) q.set('corretoraId', corretoraId);
    return `/api/relatorios/${tipo}?${q}`;
  };

  return (
    <section>
      <h2>Relatórios</h2>
      <p className="suave">Gere arquivos para guardar ou enviar. Você só inclui as carteiras às quais tem acesso. Os totais consideram apenas lançamentos ativos.</p>
      <div className="painel-form">
        <label className="campo"><span>Relatório</span>
          <select value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)}>{TIPOS.map((t) => <option key={t.id} value={t.id}>{t.rotulo}</option>)}</select></label>
        <label className="campo"><span>Carteira</span>
          <select value={carteiraId} onChange={(e) => setCarteiraId(e.target.value)}>
            <option value="">Todas as minhas carteiras</option>{carteiras.dados?.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
        <label className="campo"><span>Corretora</span>
          <select value={corretoraId} onChange={(e) => setCorretoraId(e.target.value)}>
            <option value="">Todas</option>{corretoras.dados?.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
        {(tipo === 'posicoes' || tipo === 'completo') && (
          <label className="campo"><span>Valor atualizado pelo</span>
            <select value={base} onChange={(e) => setBase(e.target.value as 'resgate' | 'base')}>
              <option value="resgate">PU de resgate (o que você receberia)</option><option value="base">PU Base (marcação a mercado)</option></select></label>
        )}
        <div className="botoes">
          <a className="botao" href={url('xlsx')} download>Baixar Excel (.xlsx)</a>
          <a className="botao secundario" href={url('pdf')} download>Baixar PDF</a>
        </div>
      </div>
    </section>
  );
}
