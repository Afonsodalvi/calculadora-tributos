// Routes of the local data store (/api/dados/**): companies, per-company screen states with
// optimistic versioning (409 when another tab saved first), backup export/import and "erase all".
// They go through the app guards like every /api route (Host/Origin, token, rate limit); src/app.js
// also refuses cross-site browser calls unless the site is listed by name in CORS_ORIGINS.
import { ErroHttp } from '../http/roteador.js';
import { ehUuid, ehChave, validarNovaEmpresa, validarAlteracaoEmpresa, validarEstado, validarBackup } from './validacao.js';

/** Body limit of the data routes (a whole year of invoices of one company fits). */
export const LIMITE_DADOS = 16 * 1024 * 1024;
export const CONFIRMACAO_APAGAR = 'apagar-tudo';

const EMPRESA = /^\/api\/dados\/empresas\/([^/]+)$/;
const ESTADO = /^\/api\/dados\/empresas\/([^/]+)\/estado\/([^/]+)$/;

const naoEncontrada = () => ({ status: 404, body: { erro: 'Empresa não encontrada.' } });

/** "2026-11-28" in the machine's local time (the date the user sees on the calendar). */
function hojeLocal(d) {
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

/**
 * @param armazem  criarArmazem(...)
 * @param bloqueio null, or the message answered (403) by every data route (public mode without token)
 */
export function moduloDados({ armazem, mostrarPasta, bloqueio = null, agora = () => new Date() }) {
  const rota = (fn) => async (ctx) => {
    if (bloqueio) return { status: 403, body: { erro: bloqueio } };
    return fn(ctx);
  };
  const lerJson = (ctx) => ctx.json(LIMITE_DADOS);

  return {
    id: 'dados',
    registrar(r) {
      r.get('/api/dados', rota(({ req }) => {
        const local = mostrarPasta(req);
        return {
          status: 200,
          body: { pasta: local ? armazem.pasta : null, arquivo: local ? armazem.arquivo : null, empresas: armazem.listarEmpresas() },
        };
      }));

      r.delete('/api/dados', rota((ctx) => {
        if (ctx.req.headers['x-confirmar'] !== CONFIRMACAO_APAGAR) {
          return { status: 400, body: { erro: `Para apagar todos os dados envie o cabeçalho x-confirmar: ${CONFIRMACAO_APAGAR}.` } };
        }
        armazem.apagarTudo();
        return { status: 204, body: null };
      }));

      r.post('/api/dados/empresas', rota(async (ctx) => {
        const dados = validarNovaEmpresa(await lerJson(ctx));
        return { status: 201, body: armazem.criarEmpresa(dados) };
      }));

      r.put(EMPRESA, rota(async (ctx) => {
        const [id] = ctx.params;
        const mudancas = validarAlteracaoEmpresa(await lerJson(ctx));
        if (!ehUuid(id)) return naoEncontrada();
        const e = armazem.alterarEmpresa(id.toLowerCase(), mudancas);
        return e ? { status: 200, body: e } : naoEncontrada();
      }));

      r.delete(EMPRESA, rota((ctx) => {
        const [id] = ctx.params;
        if (!ehUuid(id) || !armazem.apagarEmpresa(id.toLowerCase())) return naoEncontrada();
        return { status: 204, body: null };
      }));

      r.get(ESTADO, rota((ctx) => {
        const [id, chave] = ctx.params;
        if (!ehChave(chave)) throw new ErroHttp(400, 'Chave de estado inválida (use até 40 letras minúsculas, números e hífen).');
        if (!ehUuid(id)) return naoEncontrada();
        const estado = armazem.lerEstado(id.toLowerCase(), chave);
        if (estado) return { status: 200, body: estado };
        // nothing saved yet under this key: version 0 (the first save sends it and gets 409 when
        // another tab saved first); 404 stays for a company that does not exist
        return armazem.obterEmpresa(id.toLowerCase()) ? { status: 200, body: { versao: 0, dados: null, atualizadoEm: null } } : naoEncontrada();
      }));

      r.put(ESTADO, rota(async (ctx) => {
        const [id, chave] = ctx.params;
        if (!ehChave(chave)) throw new ErroHttp(400, 'Chave de estado inválida (use até 40 letras minúsculas, números e hífen).');
        const { dados, versao } = validarEstado(await lerJson(ctx));
        if (!ehUuid(id)) return naoEncontrada();
        const r2 = armazem.gravarEstado(id.toLowerCase(), chave, dados, versao);
        if (!r2) return naoEncontrada();
        if (r2.conflito) {
          return {
            status: 409,
            body: { erro: 'Estes dados foram salvos em outra aba ou janela depois que você os abriu. Recarregue para ver a versão mais nova.', ...r2.conflito },
          };
        }
        return { status: 200, body: r2 };
      }));

      r.get('/api/dados/backup', rota(() => ({
        status: 200,
        body: armazem.exportar(),
        headers: { 'content-disposition': `attachment; filename="calculadora-tributos-backup-${hojeLocal(agora())}.json"` },
      })));

      r.post('/api/dados/backup', rota(async (ctx) => {
        const empresas = validarBackup(await lerJson(ctx));
        return { status: 200, body: { importadas: armazem.importar(empresas) } };
      }));
    },
  };
}
