// First run: no company yet. Creates the first one and opens its regime's screen.
import { useEmpresas } from '../lib/empresas';
import { useInfo } from '../lib/info';
import { hrefDe, navegar } from '../lib/rota';
import { CabecalhoTela } from '../ui';
import { FormularioEmpresa } from './FormularioEmpresa';

/** `aoCriar`: called once the company exists, before the screen of its regime opens (that screen takes the focus). */
export function PrimeiraEmpresa({ aoCriar }: { aoCriar?: () => void }) {
  const { criar, pasta } = useEmpresas();
  const servidor = useInfo()?.modo === 'servidor';
  return (
    <div className="tela primeira-empresa">
      <CabecalhoTela titulo="Vamos começar pela sua empresa">
        {servidor
          ? 'A calculadora guarda as notas e os cálculos de cada empresa separados, no servidor onde ela foi publicada.'
          : 'A calculadora guarda as notas e os cálculos de cada empresa separados, aqui no seu computador. Nada é enviado para a internet.'}
      </CabecalhoTela>
      <div className="primeira-empresa-corpo">
        <FormularioEmpresa
          textoEnviar="Criar empresa e começar"
          aoEnviar={async (d) => {
            const nova = await criar(d);
            aoCriar?.();
            navegar(hrefDe(nova.regime), { substituir: true });
          }}
        />
        <p className="dica">
          Já usa a calculadora em outro computador? <a href={hrefDe('empresas')}>Importe um backup</a>.
        </p>
        {pasta ? (
          <p className="dica primeira-empresa-pasta">
            Os dados ficam em <code>{pasta}</code>.
          </p>
        ) : null}
      </div>
    </div>
  );
}
