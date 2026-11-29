// jsdom (DOMParser); the public fixtures come in as ?raw imports (testes/repo.ts needs the node environment)
import { describe, expect, it, vi } from 'vitest';
import nfseExemplo from '../../../../test/fixtures/notas/nfse-exemplo.xml?raw';
import nfceValido from '../../../../test/fixtures/notas/oficiais/nfce_valido.xml?raw';
import nfeValido from '../../../../test/fixtures/notas/oficiais/nfe_valido.xml?raw';
import erroDtd from '../../../../test/fixtures/danfse/extras/erro-dtd.xml?raw';
import erroRaizErrada from '../../../../test/fixtures/danfse/extras/erro-raiz-errada.xml?raw';
import erroTagCruzada from '../../../../test/fixtures/danfse/extras/erro-tag-cruzada.xml?raw';
import erroTruncado from '../../../../test/fixtures/danfse/extras/erro-truncado.xml?raw';
import comIbsCbs from '../../../../test/fixtures/danfse/oficiais/nfse_valido_com_IBSCBS.xml?raw';
import semIbsCbs from '../../../../test/fixtures/danfse/oficiais/nfse_valido_sem_IBSCBS.xml?raw';
import upstreamQr from '../../../../test/fixtures/danfse/upstream/TestServicoPreparacaoDanfseQRCode.xml?raw';
import { lerXml, type LeituraNfse } from './xml';

const CHAVE = '41137002211111111000111000000000022826054848833960';
const evento = (grupo: string, chave = CHAVE) =>
  `<?xml version="1.0" encoding="UTF-8"?><evento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.00"><infEvento Id="EVT${chave}1011010001"><nSeqEvento>1</nSeqEvento><pedRegEvento versao="1.00"><infPedReg Id="PRE${chave}101101001"><tpAmb>1</tpAmb><dhEvento>2026-05-20T10:00:00-03:00</dhEvento><chNFSe>${chave}</chNFSe><nPedRegEvento>1</nPedRegEvento><${grupo}><xDesc>Cancelamento de NFS-e</xDesc><cMotivo>1</cMotivo></${grupo}></infPedReg></pedRegEvento></infEvento></evento>`;

const nfse = (xml: string): LeituraNfse => {
  const l = lerXml(xml);
  if (l.tipo !== 'nfse') throw new Error(`esperava nfse, veio ${l.tipo}`);
  return l;
};

describe('lerXml: NFS-e (padrão nacional)', () => {
  it('official sample: number, key, issuer, date and amount, without the "NFS" prefix in the key', () => {
    const l = nfse(comIbsCbs);
    expect(l).toMatchObject({ numero: '228', chave: CHAVE, emitente: 'EMPRESA EMITENTE EXEMPLO LTDA', ilegivel: false, substitui: null });
    expect(l.data).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(l.valor).toMatch(/^\d+\.\d{2}$/);
  });

  it('public example: customer, service amount (vServ, not the net value), test environment', () => {
    const l = nfse(nfseExemplo);
    expect(l).toMatchObject({ numero: '42', tomador: 'CLIENTE & CIA LTDA', valor: '3200.00', data: '2027-02-10', homologacao: true });
  });

  it('upstream sample without namespace: dhProc as an attribute, short Id', () => {
    const l = nfse(upstreamQr);
    expect(l).toMatchObject({ numero: '1', chave: '123', data: '2026-07-14', valor: '100' });
  });

  it('substitution: the key of the replaced note (subst/chSubstda)', () => {
    const xml = nfseExemplo.replace('<serv>', `<subst><chSubstda>${CHAVE}</chSubstda><cMotivo>01</cMotivo></subst><serv>`);
    expect(nfse(xml).substitui).toBe(CHAVE);
  });

  it('an XML the browser cannot parse still goes to the server (it decides), with number and key by pattern', () => {
    const quebrado = semIbsCbs.replace('<xNome>', '<xNome>A & B ');
    const l = nfse(quebrado);
    expect(l).toMatchObject({ ilegivel: true, numero: '223' });
    expect(l.chave).toHaveLength(50);
    expect(nfse(erroTagCruzada)).toMatchObject({ ilegivel: true, numero: null });
    expect(nfse(erroTruncado).ilegivel).toBe(true);
  });

  it("a raw '&' skips the browser's parser (Chromium would log a CSP violation building its error page); '&amp;' and CDATA still parse", () => {
    const espiao = vi.spyOn(DOMParser.prototype, 'parseFromString');
    try {
      expect(nfse(semIbsCbs.replace('<xNome>', '<xNome>A & B '))).toMatchObject({ ilegivel: true, numero: '223' });
      expect(espiao).not.toHaveBeenCalled();
      expect(nfse(semIbsCbs.replace('<xNome>', '<xNome>A &amp; B ')).ilegivel).toBe(false);
      expect(nfse(semIbsCbs.replace('<xNome>', '<xNome><![CDATA[A & B]]> ')).ilegivel).toBe(false);
      expect(espiao).toHaveBeenCalledTimes(2);
    } finally {
      espiao.mockRestore();
    }
  });

  it('DTD and entities are never parsed here (the server refuses them with its own message)', () => {
    expect(nfse(erroDtd).ilegivel).toBe(true);
  });
});

describe('lerXml: cancellation events', () => {
  it('e101101 → Cancelada; e105102 (por substituição) → Substituída', () => {
    expect(lerXml(evento('e101101'))).toEqual({ tipo: 'evento', chave: CHAVE, situacao: 2, descricao: 'Cancelamento de NFS-e' });
    expect(lerXml(evento('e105102'))).toMatchObject({ tipo: 'evento', situacao: 1 });
    expect(lerXml(evento('e305101'))).toMatchObject({ tipo: 'evento', situacao: 2 });
  });

  it('an event that does not cancel, or without a valid key, is set aside with the reason', () => {
    expect(lerXml(evento('e202201'))).toMatchObject({ tipo: 'outro', motivo: expect.stringMatching(/não cancela/) });
    expect(lerXml(evento('e101101', '123'))).toMatchObject({ tipo: 'outro', motivo: expect.stringMatching(/chave de acesso/) });
  });
});

describe('lerXml: what cannot become a DANFSe', () => {
  it('NF-e and NFC-e (by root and by namespace)', () => {
    expect(lerXml(nfeValido)).toMatchObject({ tipo: 'outro', motivo: expect.stringMatching(/NF-e ou NFC-e/) });
    expect(lerXml(nfceValido)).toMatchObject({ tipo: 'outro', motivo: expect.stringMatching(/NF-e ou NFC-e/) });
    expect(lerXml(erroRaizErrada)).toMatchObject({ tipo: 'outro' });
  });

  it('other layouts name the root they start with; empty files say so', () => {
    expect(lerXml('<CompNfse><Nfse/></CompNfse>')).toMatchObject({ tipo: 'outro', motivo: expect.stringContaining('<CompNfse>') });
    expect(lerXml('  \n')).toMatchObject({ tipo: 'outro', motivo: 'O arquivo está vazio.' });
  });
});
