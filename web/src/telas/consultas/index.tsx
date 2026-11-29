// Tela "Consultas" (#/consultas): the official reference tables. Three tabs, each kept in the
// address (#/consultas?aba=ncm) so a link opens the right one; #/consultas?aba=classificacao&busca=200028
// opens the classification search with a word already typed. Tabs mount on first visit and keep
// their results while the person moves between them.
import { useState } from 'react';
import { useInfo } from '../../lib/info';
import { hrefDe, navegar, useRota } from '../../lib/rota';
import { Abas, CabecalhoTela } from '../../ui';
import { hrefAjuda } from '../../lib/ajuda';
import { AliquotasReferencia } from './AliquotasReferencia';
import { BuscaClassificacao } from './BuscaClassificacao';
import { ConsultaNomenclatura } from './ConsultaNomenclatura';
import { versaoEmPalavras } from './regras';
import './consultas.css';

const ABAS = ['classificacao', 'aliquotas', 'ncm'] as const;
type IdAba = (typeof ABAS)[number];

const ehAba = (v: string | null): v is IdAba => (ABAS as readonly string[]).includes(v ?? '');

export default function TelaConsultas() {
  const rota = useRota();
  const info = useInfo();
  const pedida = rota.busca.get('aba');
  const ativa: IdAba = ehAba(pedida) ? pedida : 'classificacao';
  const buscaPedida = rota.busca.get('busca');
  const [visitadas, setVisitadas] = useState<Set<IdAba>>(() => new Set([ativa]));
  if (!visitadas.has(ativa)) setVisitadas(new Set([...visitadas, ativa]));

  const versao = versaoEmPalavras(info);

  const mudar = (id: string) => {
    if (!ehAba(id) || id === ativa) return;
    navegar(hrefDe('consultas', [], { aba: id }), { substituir: true });
  };

  return (
    <div className="tela consultas">
      <CabecalhoTela titulo="Consultas">
        Tabelas oficiais da Receita Federal: classificação tributária, alíquotas de referência da CBS e do IBS, NCM e NBS.
      </CabecalhoTela>
      <p className="consultas-versao">
        {versao
          ? `As consultas usam as tabelas oficiais guardadas neste computador (${versao}). Nada é enviado para a internet.`
          : 'As consultas usam as tabelas oficiais guardadas neste computador. Nada é enviado para a internet.'}{' '}
        <a href={hrefAjuda('como-atualizar')}>Como atualizar as tabelas</a>
      </p>
      <Abas
        rotulo="Tipo de consulta"
        ativa={ativa}
        aoMudar={mudar}
        manterMontadas
        abas={[
          { id: 'classificacao', rotulo: 'Classificação tributária', conteudo: visitadas.has('classificacao') ? <BuscaClassificacao buscaPedida={buscaPedida} /> : null },
          { id: 'aliquotas', rotulo: 'Alíquotas de referência', conteudo: visitadas.has('aliquotas') ? <AliquotasReferencia /> : null },
          { id: 'ncm', rotulo: 'NCM ou NBS', conteudo: visitadas.has('ncm') ? <ConsultaNomenclatura /> : null },
        ]}
      />
    </div>
  );
}
