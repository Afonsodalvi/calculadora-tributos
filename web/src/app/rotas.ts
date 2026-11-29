// Screens of the app: route id → lazy component, title and whether it needs a company.
// To add a screen: create web/src/telas/<nome>/index.tsx (default export), add <nome> to TELAS in
// lib/rota.ts and an entry here (and in MENU if it belongs to the main navigation).
import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { Tela } from '../lib/rota';

export interface DefinicaoTela {
  titulo: string;
  /** works on a company's data (without one, the first-run form appears) */
  precisaEmpresa: boolean;
  componente: LazyExoticComponent<ComponentType>;
}

export const TELAS_APP: Record<Tela, DefinicaoTela> = {
  inicio: { titulo: 'Cadastrar empresa', precisaEmpresa: true, componente: lazy(() => import('./PrimeiraEmpresa')) },
  simples: { titulo: 'Simples Nacional', precisaEmpresa: true, componente: lazy(() => import('../telas/simples')) },
  regular: { titulo: 'Regime regular', precisaEmpresa: true, componente: lazy(() => import('../telas/regular')) },
  meses: { titulo: 'Meses', precisaEmpresa: true, componente: lazy(() => import('../telas/meses')) },
  // opens without a company: import a backup on a new computer, and the screen handles an empty list
  empresas: { titulo: 'Empresas', precisaEmpresa: false, componente: lazy(() => import('../telas/empresas')) },
  consultas: { titulo: 'Consultas', precisaEmpresa: false, componente: lazy(() => import('../telas/consultas')) },
  danfse: { titulo: 'Gerar DANFSe', precisaEmpresa: false, componente: lazy(() => import('../telas/danfse')) },
  ajuda: { titulo: 'Ajuda', precisaEmpresa: false, componente: lazy(() => import('../telas/ajuda')) },
  api: { titulo: 'API para desenvolvedores', precisaEmpresa: false, componente: lazy(() => import('../telas/api')) },
  vitrine: { titulo: 'Componentes', precisaEmpresa: false, componente: lazy(() => import('../telas/vitrine')) },
};

/** Main navigation, in this order. */
export const MENU: { tela: Tela; rotulo: string }[] = [
  { tela: 'empresas', rotulo: 'Empresas' },
  { tela: 'consultas', rotulo: 'Consultas' },
  { tela: 'danfse', rotulo: 'Gerar DANFSe' },
  { tela: 'api', rotulo: 'API' },
  { tela: 'ajuda', rotulo: 'Ajuda' },
];
