# Interface web (React + TypeScript)

A tela da calculadora. O servidor (`server.js`) serve `web/dist` na raiz; `npm start` gera essa pasta
sozinho quando ela falta ou está desatualizada (`scripts/preparar-interface.mjs`).

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor da calculadora (porta `PORT`, padrão 5180) + Vite com recarga automática (porta `VITE_PORT`, padrão 5173), que repassa `/api` ao servidor. Abra o endereço que o Vite mostra. Os dados salvos ficam numa pasta de desenvolvimento (`.dados-dev`, fora do git), nunca no `dados.db` de uso; `DATA_DIR=... npm run dev` escolhe outra. |
| `npm run build` | Gera `web/dist` (index.html + `assets/` com nomes com hash). |
| `npm run typecheck` | TypeScript estrito (`noUncheckedIndexedAccess`) em `web/`. |
| `npm run test:web` | Vitest (jsdom) em `web/src/**/*.test.ts(x)`. `npm test` roda os testes do servidor e estes. |

Para acrescentar uma dependência de desenvolvimento, use `npm install --save-dev --save-exact --legacy-peer-deps <pacote>@<versão>`:
o npm 10 quebra (`Cannot read properties of null (reading 'edgesOut')`) ao resolver os peers opcionais do
Vitest/Vite. O `package-lock.json` resultante instala normalmente com `npm install` e `npm ci`.

## Regras da página (CSP do servidor)

`script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:`. Portanto: nada de `<script>` ou
`<style>` inline, nada de CSS-in-JS que injete `<style>`, nenhuma fonte ou script de CDN. A prop `style` do React
pode (CSSOM). Os arquivos `.css` importados pelos componentes viram arquivos em `assets/`.
`assetsInlineLimit: 0`: nenhum recurso vira `data:` (a fonte seria bloqueada).

## Pastas

```
web/src/
├── main.tsx              entrada: fonte, tokens, base e <Aplicativo/>
├── estilos/              tokens.css (cores, tipo, espaço; claro e escuro) e base.css (reset, casca, impressão)
├── app/                  casca: cabeçalho, troca de empresa, status de salvamento, navegação, token,
│                         faixa de servidor fora, primeiro uso, rodapé; rotas.ts lista as telas
├── ui/                   sistema de design (importe de '../../ui'), BotaoCopiar incluído; cada arquivo começa
│                         com um exemplo de uso
├── lib/                  api, tipos, decimal, formato, datas, csv, imprimir, persistência, empresas,
│   │                     glossário, referência (tabelas oficiais em cache), envio de arquivos, rota,
│   │                     copiar (área de transferência), ajuda (âncoras e links para a tela Ajuda)
│   └── regras/           regras puras da tela (portadas da tela antiga, que saiu do repositório)
├── telas/<tela>/         uma pasta por tela, index.tsx com export default
└── testes/               preparação do Vitest e ajudantes que leem o repositório
```

## Como fazer uma tela

- Trabalhe só em `web/src/telas/<tela>/`. A tela recebe a empresa atual por `useEmpresas()` e é montada de novo
  quando a empresa muda (a casca usa `key={empresa.id}`).
- Comece com `<CabecalhoTela titulo="…">uma frase</CabecalhoTela>`: o `<h1>` recebe o foco ao trocar de tela.
- Estado que deve sobreviver a recarregar a página: `const [dados, setDados, salvo] = useEstadoSalvo(empresa.id,
  'simples', () => inicial)`. Salva sozinho 800 ms depois da última mudança e mostra o status no cabeçalho.
  Chaves combinadas: `simples`, `regular`, `meses`, `preferencias`. Guarde a nota normalizada e as escolhas,
  nunca o arquivo.
- Dinheiro é texto decimal exato (`"10000.50"`): `parseValor`, `somarDecimais`, `brl`, `pctBR`. `Number` só para
  comparar ou desenhar.
- Chamadas: `api()` (nunca lança por erro HTTP), `apiJson()` (lança `ErroApi` com mensagem pronta),
  `apiComPausa()` (respeita 429). O token e a faixa de servidor fora são da casca.
- Depois de calcular: `anunciar('DAS de fevereiro: R$ 410,09')` (leitor de tela) e mova o foco para o título
  do resultado.
- Regras que não podem se perder: ficam em `src/lib/regras/` (notas.ts, simples.ts, regular.ts, lotes.ts). Cada arquivo começa com um comentário explicando a regra, e os testes em `src/lib/regras/*.test.ts` garantem que ela continue valendo.
- `#/vitrine` mostra todos os componentes com dados inventados.
