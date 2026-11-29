// Providers + shell. Order: server info, companies, save status registry.
import { EmpresasProvider } from '../lib/empresas';
import { InfoProvider } from '../lib/info';
import { SalvamentoProvider } from '../lib/persistencia';
import { Casca } from './Casca';

export function Aplicativo() {
  return (
    <InfoProvider>
      <EmpresasProvider>
        <SalvamentoProvider>
          <Casca />
        </SalvamentoProvider>
      </EmpresasProvider>
    </InfoProvider>
  );
}
