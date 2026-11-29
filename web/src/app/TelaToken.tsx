// Token screen: when any /api call answers 401 (server published with API_TOKEN), the api client
// asks here. The token stays in sessionStorage (this tab only). "Cancelar" gives up: the call that
// needed it fails with "Acesso sem token recusado pelo servidor."
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { registrarPedidoDeToken } from '../lib/api';
import { Botao, Campo, Dialogo } from '../ui';

export function TelaToken() {
  const [pedido, setPedido] = useState<{ invalido: boolean } | null>(null);
  const [texto, setTexto] = useState('');
  const [vazio, setVazio] = useState(false);
  const resolver = useRef<((t: string | null) => void) | null>(null);

  useEffect(
    () =>
      registrarPedidoDeToken(
        (invalido) =>
          new Promise<string | null>((ok) => {
            resolver.current = ok;
            setTexto('');
            setVazio(false);
            setPedido({ invalido });
          }),
      ),
    [],
  );

  const terminar = (t: string | null) => {
    resolver.current?.(t);
    resolver.current = null;
    setPedido(null);
  };

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (!texto.trim()) {
      setVazio(true);
      return;
    }
    terminar(texto.trim());
  };

  return (
    <Dialogo
      aberto={pedido != null}
      aoFechar={() => terminar(null)}
      titulo="Este servidor pede um token de acesso"
      descricao="Quem publicou a calculadora em um servidor informa o token. Ele fica guardado só enquanto esta aba estiver aberta."
      acoes={
        <>
          <Botao variante="secundario" onClick={() => terminar(null)}>
            Cancelar
          </Botao>
          <Botao type="submit" form="form-token">
            Entrar
          </Botao>
        </>
      }
    >
      <form id="form-token" onSubmit={enviar} noValidate>
        <Campo
          rotulo="Token de acesso"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setVazio(false);
          }}
          erro={vazio ? 'Digite o token.' : pedido?.invalido ? 'Token inválido. Confira com quem publicou a calculadora e digite de novo.' : undefined}
          className="campo-codigo"
          data-autofoco=""
        />
      </form>
    </Dialogo>
  );
}
