// Where the NFS-e XMLs come in: drag and drop (files or whole folders), the file picker, a folder
// picker. It only hands the chosen files to the screen; ui/ZonaDeArquivos sends to /api/notas, so
// this one mirrors its look (same classes) without its upload.
import { useId, useRef, useState } from 'react';
import { arquivosDoArraste } from '../../lib/arquivos';
import { Botao } from '../../ui';
import '../../ui/ZonaDeArquivos.css';

/** XML and ZIP only: a DANFSe PDF cannot become a DANFSe again. */
export const ACEITAR_XML = '.xml,.zip,text/xml,application/xml,application/zip';

export function ZonaXml({ aoEscolher, desabilitado = false }: { aoEscolher: (arquivos: File[]) => void; desabilitado?: boolean }) {
  const idDica = useId();
  const entradaArquivos = useRef<HTMLInputElement>(null);
  const entradaPasta = useRef<HTMLInputElement>(null);
  const [arrastando, setArrastando] = useState(0);

  return (
    <div
      className={['zona-alvo', 'danfse-zona', arrastando > 0 ? 'zona-ativa' : '', desabilitado ? 'zona-desabilitada' : ''].filter(Boolean).join(' ')}
      onDragEnter={(e) => {
        e.preventDefault();
        if (!desabilitado) setArrastando((n) => n + 1);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = desabilitado ? 'none' : 'copy';
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        setArrastando((n) => Math.max(0, n - 1));
      }}
      onDrop={(e) => {
        e.preventDefault();
        setArrastando(0);
        if (desabilitado) return;
        // read the items before the event ends (folders included)
        void arquivosDoArraste(e.dataTransfer).then((lista) => {
          if (lista.length) aoEscolher(lista);
        });
      }}
    >
      <svg className="zona-icone" viewBox="0 0 48 48" aria-hidden="true">
        <path d="M12 6h18l8 8v28H12z" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M30 6v8h8" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="m20 22-4.5 5 4.5 5M30 22l4.5 5-4.5 5M26.5 20l-3 14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div className="zona-textos">
        <p className="zona-titulo">Arraste aqui os XMLs das NFS-e</p>
        <p className="zona-dica" id={idDica}>
          Um ou vários arquivos, uma pasta inteira ou um ZIP. Pode mandar junto o XML do evento de cancelamento: a nota já vem marcada como
          cancelada.
        </p>
        <div className="linha-acoes">
          <Botao variante="secundario" disabled={desabilitado} aria-describedby={idDica} onClick={() => entradaArquivos.current?.click()}>
            Escolher arquivos
          </Botao>
          <Botao variante="discreto" disabled={desabilitado} onClick={() => entradaPasta.current?.click()}>
            Escolher uma pasta inteira
          </Botao>
        </div>
      </div>
      <input
        ref={entradaArquivos}
        type="file"
        multiple
        accept={ACEITAR_XML}
        hidden
        tabIndex={-1}
        data-testid="danfse-arquivos"
        onChange={(e) => {
          const lista = [...(e.target.files ?? [])];
          e.target.value = '';
          if (lista.length) aoEscolher(lista);
        }}
      />
      <input
        ref={entradaPasta}
        type="file"
        multiple
        hidden
        tabIndex={-1}
        {...{ webkitdirectory: '', directory: '' }}
        onChange={(e) => {
          const lista = [...(e.target.files ?? [])];
          e.target.value = '';
          if (lista.length) aoEscolher(lista);
        }}
      />
    </div>
  );
}
