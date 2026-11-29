import { describe, expect, it } from 'vitest';
import { aplicarSituacoes, estadoDoItem, resumoGeracao, resumoLeitura, type EventoGuardado, type ItemDanfse } from './itens';

const CHAVE_A = 'A'.repeat(50);
const CHAVE_B = 'B'.repeat(50);

const item = (id: string, chave: string | null, extra: Partial<ItemDanfse> = {}): ItemDanfse => ({
  id,
  arquivo: new File(['<NFSe/>'], `${id}.xml`),
  nome: `${id}.xml`,
  leitura: { tipo: 'nfse', numero: id, chave, substitui: null, emitente: null, tomador: null, data: null, valor: null, homologacao: false, ilegivel: false },
  situacao: 0,
  origem: null,
  canhoto: true,
  naFila: false,
  gerando: false,
  erro: null,
  pdf: null,
  ...extra,
});
const pdf = { blob: new Blob(['%PDF']), opcoes: { stc: 0 as const, canhoto: true, modo: 'corrigido' as const } };
const ev = (situacao: 1 | 2): EventoGuardado => ({ situacao, descricao: situacao === 2 ? 'Cancelamento de NFS-e' : 'Cancelamento de NFS-e por substituição', arquivo: 'evento.xml' });

describe('aplicarSituacoes', () => {
  it('an event marks its note and puts a generated PDF back in the queue', () => {
    const r = aplicarSituacoes([item('1', CHAVE_A, { pdf }), item('2', CHAVE_B)], new Map([[CHAVE_A, ev(2)]]), new Map());
    expect(r.marcadas).toBe(1);
    expect(r.itens[0]).toMatchObject({ situacao: 2, naFila: true, origem: { tipo: 'evento', texto: 'Cancelamento de NFS-e (arquivo evento.xml)' } });
    expect(r.itens[1]).toMatchObject({ situacao: 0, naFila: false, origem: null });
  });

  it('a situação chosen by hand is never overridden', () => {
    const r = aplicarSituacoes([item('1', CHAVE_A, { origem: { tipo: 'manual', texto: '' } })], new Map([[CHAVE_A, ev(2)]]), new Map());
    expect(r.marcadas).toBe(0);
    expect(r.itens[0]?.situacao).toBe(0);
  });

  it('substitution marks the replaced note; an event beats a substitution', () => {
    const sub = new Map([[CHAVE_A, '300']]);
    const r = aplicarSituacoes([item('1', CHAVE_A)], new Map(), sub);
    expect(r.itens[0]).toMatchObject({ situacao: 1, origem: { tipo: 'substituicao', texto: 'Substituída pela NFS-e nº 300, que está na lista' } });
    const r2 = aplicarSituacoes(r.itens, new Map([[CHAVE_A, ev(2)]]), sub);
    expect(r2.itens[0]).toMatchObject({ situacao: 2, origem: { tipo: 'evento' } });
    // applying again changes nothing
    const r3 = aplicarSituacoes(r2.itens, new Map([[CHAVE_A, ev(2)]]), sub);
    expect(r3.marcadas).toBe(0);
    expect(r3.itens[0]).toBe(r2.itens[0]);
  });
});

describe('estadoDoItem', () => {
  it('pronto only while the PDF matches the options on screen', () => {
    expect(estadoDoItem(item('1', null, { pdf }), 'corrigido')).toBe('pronto');
    expect(estadoDoItem(item('1', null, { pdf }), 'fiel')).toBe('desatualizado');
    expect(estadoDoItem(item('1', null, { pdf, situacao: 2 }), 'corrigido')).toBe('desatualizado');
    expect(estadoDoItem(item('1', null), 'corrigido')).toBe('sem-pdf');
    expect(estadoDoItem(item('1', null, { naFila: true }), 'corrigido')).toBe('fila');
    expect(estadoDoItem(item('1', null, { naFila: true, gerando: true }), 'corrigido')).toBe('gerando');
    expect(estadoDoItem(item('1', null, { erro: { mensagem: 'x', detalhe: null } }), 'corrigido')).toBe('erro');
  });
});

describe('summaries', () => {
  it('reading', () => {
    expect(resumoLeitura({ adicionadas: 2, repetidas: 1, eventos: 1, marcadas: 1, eventosSemNota: 0, ignorados: 1 })).toBe(
      '2 notas adicionadas. 1 arquivo era de uma nota que já estava na lista. 1 evento de cancelamento lido. 1 nota marcada como cancelada ou substituída. 1 arquivo ignorado: veja o motivo abaixo.',
    );
    expect(resumoLeitura({ adicionadas: 0, repetidas: 0, eventos: 2, marcadas: 0, eventosSemNota: 2, ignorados: 0 })).toBe(
      '2 eventos de cancelamento lidos. 2 eventos são de notas que ainda não estão na lista: eles valem quando elas forem adicionadas.',
    );
    expect(resumoLeitura({ adicionadas: 0, repetidas: 0, eventos: 0, marcadas: 0, eventosSemNota: 0, ignorados: 0 })).toBe('Nenhuma NFS-e nova nos arquivos escolhidos.');
  });

  it('generation', () => {
    expect(resumoGeracao({ gerados: 3, falhas: 1, cancelado: false, semPdf: 0, parada: null })).toBe('3 PDFs gerados. 1 nota não pôde ser gerada: veja o motivo na lista.');
    expect(resumoGeracao({ gerados: 1, falhas: 0, cancelado: true, semPdf: 4, parada: null })).toBe('Geração cancelada. 1 PDF gerado. 4 notas ficaram sem PDF.');
    expect(resumoGeracao({ gerados: 0, falhas: 1, cancelado: false, semPdf: 2, parada: 'Não foi possível falar com a calculadora.' })).toBe(
      'A geração parou: Não foi possível falar com a calculadora. Nenhum PDF gerado. 1 nota não pôde ser gerada: veja o motivo na lista. 2 notas ficaram sem PDF.',
    );
  });
});
