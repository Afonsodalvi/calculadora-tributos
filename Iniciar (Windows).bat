@echo off
chcp 65001 >nul
rem Calculadora de tributos no Windows: dê dois cliques neste arquivo.
rem Confere o Node.js LTS, roda "npm ci" na primeira vez (ou quando as
rem dependências mudam), roda "npm start" e abre o navegador.
setlocal
title Calculadora de tributos
pushd "%~dp0"

set "LINK_NODE=https://nodejs.org/pt-br/download"
set "MARCA=node_modules/.calculadora-tributos-instalacao"

rem Node.js acabou de ser instalado: esta janela pode ainda não enxergar o PATH novo.
where node >nul 2>nul
if errorlevel 1 if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%ProgramFiles%\nodejs;%PATH%"
where node >nul 2>nul
if errorlevel 1 goto :sem_node

node --input-type=module -e "import { nodeSuportado } from './src/http/versao-node.js';process.exitCode=nodeSuportado()?0:1" >nul 2>nul
if errorlevel 1 goto :node_antigo

rem Primeira vez, ou o package-lock.json mudou desde a última instalação.
node -e "const f=require('fs'),c=require('crypto');let s='';try{s=f.readFileSync(process.env.MARCA,'utf8')}catch(e){}process.exit(s===c.createHash('sha256').update(f.readFileSync('package-lock.json')).update(process.platform+process.arch).digest('hex')?0:1)" >nul 2>nul
if not errorlevel 1 goto :iniciar
echo Instalando o que a calculadora precisa (só na primeira vez; leva alguns minutos e precisa de internet)...
call npm ci --no-audit --no-fund --loglevel=error
if errorlevel 1 goto :falha_instalacao
node -e "const f=require('fs'),c=require('crypto');f.writeFileSync(process.env.MARCA,c.createHash('sha256').update(f.readFileSync('package-lock.json')).update(process.platform+process.arch).digest('hex'))"

:iniciar
echo.
echo Para fechar a calculadora, feche esta janela. Se apertar Ctrl+C e a janela perguntar "Deseja finalizar o arquivo em lotes (S/N)?", responda S.
echo.
set "ABRIR_NAVEGADOR=1"
call npm start
echo.
echo A calculadora foi fechada. Se apareceu um erro acima, ele explica o motivo.
goto :fim

:sem_node
echo A calculadora precisa do Node.js LTS atualizado (22.22.2+, 24.15+ ou 26), e ele não foi encontrado neste computador.
echo Instale a versão LTS em %LINK_NODE% e depois abra este arquivo de novo.
goto :fim

:node_antigo
for /f "delims=" %%v in ('node --version') do set "VERSAO_NODE=%%v"
echo Este computador tem o Node.js %VERSAO_NODE%, mas a calculadora precisa do Node.js LTS atualizado (22.22.2+, 24.15+ ou 26).
echo Instale a versão LTS em %LINK_NODE% e depois abra este arquivo de novo.
goto :fim

:falha_instalacao
echo.
echo Não foi possível instalar. Confira a conexão com a internet e abra este arquivo de novo.
goto :fim

:fim
echo.
popd
pause
endlocal
