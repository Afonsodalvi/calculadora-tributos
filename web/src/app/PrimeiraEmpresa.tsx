// First run: no company yet. Creates the first one and opens its regime's screen.
import { useEmpresas } from '../lib/empresas';
import { useInfo } from '../lib/info';
import { hrefDe, navegar } from '../lib/rota';
import { CabecalhoTela } from '../ui';
import { FormularioEmpresa } from './FormularioEmpresa';

export function PrimeiraEmpresa() {
  const { criar } = useEmpresas();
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
            navegar(hrefDe(nova.regime), { substituir: true });
          }}
        />
        <p className="dica">
          Já usa a calculadora em outro computador? <a href={hrefDe('empresas')}>Importe um backup</a>.
        </p>
      </div>
    </div>
  );
}

export default PrimeiraEmpresa;
