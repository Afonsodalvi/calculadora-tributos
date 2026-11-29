import { afterEach, describe, expect, it } from 'vitest';
import type { Empresa } from '../../lib/tipos';
import { esquecerAviso, guardarAviso, lerAviso } from './avisoPendente';
import {
  confirmacaoApagarValida,
  dadosDesligados,
  lerArquivoBackup,
  lerPrevia,
  listaNomes,
  mensagemImportado,
  MSG_GRANDE,
  MSG_NAO_E_BACKUP,
  MSG_SEM_EMPRESAS,
  MSG_VERSAO_NOVA,
  nomeDoArquivo,
} from './backup';

const A: Empresa = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', nome: 'Oficina Exemplo', cnpj: null, regime: 'regular', criadaEm: '2026-01-01T00:00:00.000Z', atualizadaEm: '2026-01-01T00:00:00.000Z' };
const backup = (empresas: unknown[], extra: Record<string, unknown> = {}) =>
  JSON.stringify({ formato: 'calculadora-tributos-backup', versao: 1, exportadoEm: '2026-11-20T15:30:00.000Z', empresas, ...extra });

describe('lerPrevia', () => {
  it('lists the companies, which ones replace a company here, and what each one brings', () => {
    const p = lerPrevia(
      backup([
        { ...A, id: A.id.toUpperCase(), nome: 'Oficina Exemplo (backup)', estados: { regular: {}, meses: {} } },
        { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', nome: '  Padaria   Nova ', cnpj: '11222333000181', regime: 'simples', criadaEm: '', atualizadaEm: '', estados: {} },
      ]),
      [A],
    );
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.exportadoEm).toBe('2026-11-20T15:30:00.000Z');
    expect(p.substituidas).toBe(1);
    expect(p.empresas.map((e) => [e.nome, e.substitui?.nome ?? null, e.partes])).toEqual([
      ['Oficina Exemplo (backup)', 'Oficina Exemplo', ['regime regular', 'meses']],
      ['Padaria Nova', null, []],
    ]);
  });

  it('refuses what is not a backup, a newer format and an empty one, in plain words', () => {
    expect(lerPrevia('não é json', [])).toEqual({ ok: false, erro: MSG_NAO_E_BACKUP });
    expect(lerPrevia('{"formato":"outra-coisa"}', [])).toEqual({ ok: false, erro: MSG_NAO_E_BACKUP });
    expect(lerPrevia('[]', [])).toEqual({ ok: false, erro: MSG_NAO_E_BACKUP });
    expect(lerPrevia(backup([], { versao: 2 }), [])).toEqual({ ok: false, erro: MSG_VERSAO_NOVA });
    expect(lerPrevia(backup([]), [])).toEqual({ ok: false, erro: MSG_SEM_EMPRESAS });
    expect(lerPrevia(JSON.stringify({ formato: 'calculadora-tributos-backup', versao: 1 }), []).ok).toBe(false);
  });

  it('accepts a file saved with a BOM', () => {
    expect(lerPrevia(`\uFEFF${backup([{ ...A, estados: {} }])}`, []).ok).toBe(true);
  });

  it('checks the size before reading the file', async () => {
    const grande = { size: 16 * 1024 * 1024 + 1, text: () => Promise.reject(new Error('não deveria ler')) } as unknown as File;
    expect(await lerArquivoBackup(grande, [])).toEqual({ ok: false, erro: MSG_GRANDE });
    const ok = new File([backup([{ ...A, estados: {} }])], 'b.json', { type: 'application/json' });
    expect((await lerArquivoBackup(ok, [])).ok).toBe(true);
  });
});

describe('texts', () => {
  it('joins names and says what the import did', () => {
    expect(listaNomes(['A'])).toBe('A');
    expect(listaNomes(['A', 'B', 'C'])).toBe('A, B e C');
    const e = (nome: string, substitui: Empresa | null) => ({ id: '', nome, cnpj: null, regime: null, partes: [], substitui });
    expect(mensagemImportado([e('A', null)], 1)).toBe('Backup importado: 1 empresa (A).');
    expect(mensagemImportado([e('A', A), e('B', null)], 2)).toBe('Backup importado: 2 empresas (A e B). Uma delas substituiu o cadastro que já existia aqui.');
    expect(mensagemImportado([e('A', A)], 1)).toMatch(/Ela substituiu/);
  });

  it('the typed confirmation ignores case, spaces and a hyphen', () => {
    for (const t of ['apagar tudo', ' Apagar  Tudo ', 'APAGAR-TUDO']) expect(confirmacaoApagarValida(t)).toBe(true);
    for (const t of ['', 'apagar', 'sim', 'apagar tudo!']) expect(confirmacaoApagarValida(t)).toBe(false);
  });

  it('file name of a path (Windows too)', () => {
    expect(nomeDoArquivo('/home/x/.local/share/calculadora-tributos/dados.db')).toBe('dados.db');
    expect(nomeDoArquivo('C:\\Users\\x\\AppData\\Roaming\\Calculadora de Tributos\\dados.db')).toBe('dados.db');
  });

  it('saving is off when /api/info says so or the data routes name API_TOKEN', () => {
    expect(dadosDesligados(null, null)).toBe(false);
    expect(dadosDesligados({ dadosSalvos: false }, null)).toBe(true);
    expect(dadosDesligados({ dadosSalvos: true }, null)).toBe(false);
    expect(dadosDesligados(null, 'Os dados salvos ficam desligados… defina API_TOKEN para usá-los.')).toBe(true);
    expect(dadosDesligados(null, 'Não foi possível falar com a calculadora.')).toBe(false);
  });
});

describe('message kept across a remount', () => {
  afterEach(() => esquecerAviso());
  it('is read once by the screen that mounts right after, then forgotten; old ones expire', () => {
    guardarAviso('Agora você está trabalhando com A.', 'lista', 1000);
    expect(lerAviso('dados', 1500)).toBeNull();
    expect(lerAviso('lista', 1500)).toBe('Agora você está trabalhando com A.');
    expect(lerAviso('lista', 7000)).toBeNull();
    esquecerAviso();
    expect(lerAviso('lista', 1500)).toBeNull();
  });
});
