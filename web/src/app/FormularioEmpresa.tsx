// Company form (first run, "Nova empresa", "Editar empresa"): name, CNPJ or CPF (optional,
// check digits verified), regime with a "Não sei" helper.
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { formatarDocumento, validarDocumento } from '../lib/documento';
import type { EmpresaPedido, Regime } from '../lib/tipos';
import { Aviso, Botao, Campo } from '../ui';

export interface FormularioEmpresaProps {
  inicial?: Partial<EmpresaPedido>;
  /** saves; throw an Error with a message to show it */
  aoEnviar: (dados: EmpresaPedido) => Promise<void>;
  textoEnviar: string;
  /** extra buttons (Cancelar) */
  acoes?: ReactNode;
  id?: string;
}

export function FormularioEmpresa({ inicial, aoEnviar, textoEnviar, acoes, id }: FormularioEmpresaProps) {
  const base = useId();
  const [nome, setNome] = useState(inicial?.nome ?? '');
  const [cnpj, setCnpj] = useState(inicial?.cnpj ? formatarDocumento(inicial.cnpj) : '');
  const [regime, setRegime] = useState<Regime | ''>(inicial?.regime ?? '');
  const [naoSei, setNaoSei] = useState(false);
  const [erros, setErros] = useState<{ nome?: string; cnpj?: string; regime?: string; geral?: string }>({});
  const [enviando, setEnviando] = useState(false);

  /** the message of a field goes away as soon as the person changes it (the full check runs on submit) */
  const limpar = (campo: 'nome' | 'cnpj' | 'regime') =>
    setErros((x) => {
      if (!x[campo]) return x;
      const resto = { ...x };
      delete resto[campo];
      return resto;
    });

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const n = nome.trim();
    const doc = validarDocumento(cnpj);
    const novos: typeof erros = {};
    if (!n) novos.nome = 'Digite o nome da empresa.';
    else if (n.length > 120) novos.nome = 'Use até 120 caracteres.';
    if (!doc.ok) novos.cnpj = doc.erro;
    if (!regime) novos.regime = 'Escolha o regime. Se não souber, abra "Não sei qual é" logo abaixo.';
    setErros(novos);
    if (Object.keys(novos).length || !doc.ok || !regime) {
      const primeiro = novos.nome ? `${base}-nome` : novos.cnpj ? `${base}-cnpj` : `${base}-regime-simples`;
      document.getElementById(primeiro)?.focus();
      return;
    }
    setEnviando(true);
    try {
      await aoEnviar({ nome: n, cnpj: doc.valor, regime });
    } catch (err) {
      setErros({ geral: err instanceof Error ? err.message : String(err) });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form id={id} className="form-empresa pilha" onSubmit={enviar} noValidate>
      {erros.geral ? (
        <Aviso tipo="erro" anunciar>
          {erros.geral}
        </Aviso>
      ) : null}
      <Campo id={`${base}-nome`} rotulo="Nome da empresa" value={nome} onChange={(e) => {
          setNome(e.target.value);
          limpar('nome');
        }} erro={erros.nome} obrigatorio maxLength={120} autoComplete="organization" />
      <Campo
        id={`${base}-cnpj`}
        rotulo="CNPJ ou CPF"
        obrigatorio={false}
        dica="Com ele, a calculadora separa as notas desta empresa das notas de outras empresas."
        value={cnpj}
        onChange={(e) => {
          setCnpj(e.target.value);
          limpar('cnpj');
        }}
        onBlur={() => {
          const d = validarDocumento(cnpj);
          if (d.ok && d.valor) setCnpj(formatarDocumento(d.valor));
        }}
        erro={erros.cnpj}
        inputMode="text"
        autoComplete="off"
        spellCheck={false}
        placeholder="00.000.000/0000-00"
      />
      <fieldset className="grupo-opcoes" aria-describedby={erros.regime ? `${base}-regime-erro` : undefined}>
        <legend>Regime de tributação</legend>
        <label className="opcao">
          <input id={`${base}-regime-simples`} type="radio" name={`${base}-regime`} value="simples" checked={regime === 'simples'} onChange={() => {
            setRegime('simples');
            limpar('regime');
          }} />
          <span className="opcao-texto">
            <span>Simples Nacional</span>
            <small>ME e EPP que pagam o DAS todo mês</small>
          </span>
        </label>
        <label className="opcao">
          <input type="radio" name={`${base}-regime`} value="regular" checked={regime === 'regular'} onChange={() => {
            setRegime('regular');
            limpar('regime');
          }} />
          <span className="opcao-texto">
            <span>Lucro Presumido ou Lucro Real</span>
            <small>Regime regular: cada tributo pago separado</small>
          </span>
        </label>
        {erros.regime ? (
          <p id={`${base}-regime-erro`} className="campo-erro">
            {erros.regime}
          </p>
        ) : null}
        <div className="nao-sei">
          <Botao variante="discreto" tamanho="pequeno" aria-expanded={naoSei} aria-controls={`${base}-nao-sei`} onClick={() => setNaoSei((v) => !v)}>
            Não sei qual é
          </Botao>
          <div id={`${base}-nao-sei`} hidden={!naoSei} className="nao-sei-texto">
            <p>
              <strong>Simples Nacional:</strong> a empresa paga quase todos os tributos numa guia só por mês, o DAS. Se recebe essa guia, é Simples.
            </p>
            <p>
              <strong>Regime regular:</strong> Lucro Presumido ou Lucro Real, com IRPJ, CSLL, PIS, Cofins, ICMS ou ISS pagos em guias separadas. Na dúvida, pergunte ao seu contador.
            </p>
          </div>
        </div>
      </fieldset>
      <div className="linha-acoes">
        <Botao type="submit" ocupado={enviando} textoOcupado="Salvando…">
          {textoEnviar}
        </Botao>
        {acoes}
      </div>
    </form>
  );
}
