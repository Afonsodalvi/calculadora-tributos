// Banner when the local server stops answering (closed terminal, computer asleep). It checks
// /api/saude every 5 s while the banner is up and disappears by itself when the server is back;
// "Tentar de novo" checks right away and reloads the company list and the info.
import { useCallback, useEffect, useState } from 'react';
import { aoMudarConexao, api, estadoConexao, type EstadoConexao } from '../lib/api';
import { MSG_SERVIDOR_FORA } from '../lib/mensagens';
import { Aviso, Botao } from '../ui';

export function FaixaServidor({ aoVoltar }: { aoVoltar: () => void }) {
  const [estado, setEstado] = useState<EstadoConexao>(estadoConexao);
  const [verificando, setVerificando] = useState(false);

  useEffect(
    () =>
      aoMudarConexao((e) => {
        setEstado(e);
        if (e === 'ok') aoVoltar();
      }),
    [aoVoltar],
  );

  const verificar = useCallback(async () => {
    setVerificando(true);
    try {
      await api('/api/saude');
    } catch {
      /* still out: the banner stays */
    } finally {
      setVerificando(false);
    }
  }, []);

  useEffect(() => {
    if (estado !== 'fora') return;
    const t = setInterval(() => void verificar(), 5000);
    return () => clearInterval(t);
  }, [estado, verificar]);

  if (estado !== 'fora') return null;
  return (
    <div className="faixa-servidor moldura">
      <Aviso
        tipo="erro"
        anunciar
        titulo={MSG_SERVIDOR_FORA}
        acoes={
          <Botao variante="secundario" tamanho="pequeno" ocupado={verificando} textoOcupado="Verificando…" onClick={() => void verificar()}>
            Tentar de novo
          </Botao>
        }
      >
        Se você fechou o terminal, abra a calculadora de novo (npm start na pasta do projeto). O que já foi salvo continua guardado.
      </Aviso>
    </div>
  );
}
