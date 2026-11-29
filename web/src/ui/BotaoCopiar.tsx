// "Copiar" button: copies a text, says "Copiado" for two seconds and tells screen readers.
//   <BotaoCopiar texto="200028" rotulo="Copiar código" descricao="o código 200028" />
import { useEffect, useRef, useState } from 'react';
import { anunciar } from '../lib/anunciar';
import { copiarTexto } from '../lib/copiar';
import { Botao } from './Botao';
import './BotaoCopiar.css';

export function BotaoCopiar({ texto, rotulo = 'Copiar', descricao, variante = 'discreto' }: { texto: string; rotulo?: string; descricao?: string; variante?: 'discreto' | 'secundario' }) {
  const [estado, setEstado] = useState<'parado' | 'copiado' | 'falhou'>('parado');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  return (
    <Botao
      variante={variante}
      tamanho="pequeno"
      className="botao-copiar"
      aria-label={descricao ? `${rotulo}: ${descricao}` : undefined}
      onClick={async () => {
        const ok = await copiarTexto(texto);
        setEstado(ok ? 'copiado' : 'falhou');
        anunciar(ok ? `${descricao ? capitalizar(descricao) : 'Texto'} copiado.` : 'Não foi possível copiar. Selecione o texto e use Ctrl+C.');
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setEstado('parado'), 2000);
      }}
    >
      {estado === 'copiado' ? 'Copiado' : estado === 'falhou' ? 'Não copiou' : rotulo}
    </Botao>
  );
}

const capitalizar = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
