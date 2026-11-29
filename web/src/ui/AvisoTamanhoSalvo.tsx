// Warning near the size limit of the saved work (16 MB per screen and company, src/dados/modulo.js):
// past it every save is refused, so the person learns before, with what to do.
import { AVISO_ESTADO, LIMITE_ESTADO } from '../lib/persistencia';
import { Aviso } from './Aviso';

/** "12,4 MB" (a display size, not money: one decimal place is enough). */
export const megabytes = (bytes: number): string => `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;

export function AvisoTamanhoSalvo({ bytes }: { bytes: number | null | undefined }) {
  if (bytes == null || bytes <= AVISO_ESTADO || bytes > LIMITE_ESTADO) return null;
  return (
    <Aviso tipo="alerta" compacto titulo="O trabalho salvo desta empresa está ficando grande">
      Está com {megabytes(bytes)} de {megabytes(LIMITE_ESTADO)}. Perto do limite a calculadora deixa de salvar: remova as notas de meses já fechados (o resumo deles continua na tela Meses).
    </Aviso>
  );
}
