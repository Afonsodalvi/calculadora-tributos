// Company switcher in the header: shows the current company; the menu switches company, creates a
// new one, edits this one (name, CNPJ, regime) and links to "Empresas".
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { formatarDocumento } from '../lib/documento';
import { NOMES_REGIME, useEmpresas } from '../lib/empresas';
import { hrefDe, lerRota, navegar, telaDeCalculo } from '../lib/rota';
import { Botao, Dialogo } from '../ui';
import { FormularioEmpresa } from './FormularioEmpresa';

export function SeletorEmpresa() {
  const { empresas, atual, escolher, criar, atualizar } = useEmpresas();
  const [aberto, setAberto] = useState(false);
  const [dialogo, setDialogo] = useState<'nova' | 'editar' | null>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  /** the menu opens to the right of the button when, aligned to its right edge, it would leave the screen on the left */
  const [aEsquerda, setAEsquerda] = useState(false);
  const idMenu = useId();

  // measured before the browser paints (no flicker); jsdom measures 0, so nothing changes in tests
  useLayoutEffect(() => {
    if (!aberto) {
      setAEsquerda(false);
      return;
    }
    const m = menu.current;
    if (m && m.getBoundingClientRect().left < 0) setAEsquerda(true);
  }, [aberto]);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAberto(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAberto(false);
        botao.current?.focus();
      }
    };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', tecla);
    // first item gets focus
    raiz.current?.querySelector<HTMLElement>('.seletor-menu button, .seletor-menu a')?.focus();
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', tecla);
    };
  }, [aberto]);

  if (!atual) return null;

  const abrirDialogo = (d: 'nova' | 'editar') => {
    // the visible "Empresa" button becomes the dialog's origin: focus returns to it on close
    // (the menu item that opened it is hidden by then)
    botao.current?.focus();
    setAberto(false);
    setDialogo(d);
  };

  return (
    <div className="seletor-empresa" ref={raiz}>
      <button ref={botao} type="button" className="seletor-botao" aria-expanded={aberto} aria-controls={idMenu} onClick={() => setAberto((a) => !a)}>
        <span className="seletor-rotulo">Empresa</span>
        <span className="seletor-nome">{atual.nome}</span>
        <span className="seletor-regime">{NOMES_REGIME[atual.regime]}</span>
        <svg className="seletor-seta" viewBox="0 0 12 8" aria-hidden="true">
          <path d="M1 1.5 6 6.5l5-5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      </button>
      <div ref={menu} id={idMenu} className={aEsquerda ? 'seletor-menu seletor-menu-esquerda' : 'seletor-menu'} hidden={!aberto}>
        {empresas.length > 1 ? (
          <>
            <p className="seletor-titulo">Trocar de empresa</p>
            <ul>
              {empresas.map((e) => (
                <li key={e.id}>
                  <button
                    type="button"
                    className="seletor-item"
                    aria-current={e.id === atual.id ? 'true' : undefined}
                    onClick={() => {
                      escolher(e.id);
                      if (e.id !== atual.id && telaDeCalculo(lerRota().tela)) navegar(hrefDe(e.regime));
                      setAberto(false);
                      botao.current?.focus();
                    }}
                  >
                    <span className="seletor-item-nome">{e.nome}</span>
                    <span className="seletor-item-detalhe">
                      {NOMES_REGIME[e.regime]}
                      {e.cnpj ? `, ${formatarDocumento(e.cnpj)}` : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        <div className="seletor-acoes">
          <Botao variante="discreto" tamanho="pequeno" onClick={() => abrirDialogo('nova')}>
            Nova empresa
          </Botao>
          <Botao variante="discreto" tamanho="pequeno" onClick={() => abrirDialogo('editar')}>
            Editar esta empresa
          </Botao>
          <a className="botao botao-discreto botao-pequeno" href={hrefDe('empresas')} onClick={() => setAberto(false)}>
            <span>Gerenciar empresas</span>
          </a>
        </div>
      </div>

      <Dialogo aberto={dialogo === 'nova'} aoFechar={() => setDialogo(null)} titulo="Nova empresa" descricao="Os dados de cada empresa ficam separados.">
        <FormularioEmpresa
          textoEnviar="Criar empresa"
          aoEnviar={async (d) => {
            const nova = await criar(d);
            setDialogo(null);
            navegar(hrefDe(nova.regime));
          }}
          acoes={
            <Botao variante="secundario" onClick={() => setDialogo(null)}>
              Cancelar
            </Botao>
          }
        />
      </Dialogo>
      <Dialogo aberto={dialogo === 'editar'} aoFechar={() => setDialogo(null)} titulo="Editar empresa">
        <FormularioEmpresa
          inicial={atual}
          textoEnviar="Salvar"
          aoEnviar={async (d) => {
            const atualizada = await atualizar(atual.id, d);
            setDialogo(null);
            if (atualizada.regime !== atual.regime && telaDeCalculo(lerRota().tela)) navegar(hrefDe(atualizada.regime));
          }}
          acoes={
            <Botao variante="secundario" onClick={() => setDialogo(null)}>
              Cancelar
            </Botao>
          }
        />
      </Dialogo>
    </div>
  );
}
