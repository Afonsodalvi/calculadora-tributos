# Calculadora de tributos (Simples Nacional + Regime Regular) — imagem para publicar a API e a tela.
# docker build -t calculadora-tributos .
# docker run -d -p 127.0.0.1:5180:5180 -v calculadora-dados:/data -e API_TOKEN="$(cat ~/calculadora-api-token.txt)" -e ALLOWED_HOSTS=calc.suaempresa.com.br -e TRUST_PROXY=1 calculadora-tributos
# (publicado só no 127.0.0.1 do host, atrás de um proxy reverso com HTTPS: veja o README, "Publicar a API")
#
# Dados salvos (empresas e telas, /api/dados): ficam em DATA_DIR=/data, um volume. Use um volume com
# nome (-v calculadora-dados:/data) para não perdê-los ao recriar o contêiner, e faça backups com
# GET /api/dados/backup. Sem API_TOKEN (PUBLIC_API=1) as rotas de dados ficam desligadas.

# 1) build: all dependencies (Vite, TypeScript) and `npm run build` → web/dist
FROM node:24-slim AS construcao
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/index.html web/tsconfig.json web/vite.config.ts ./web/
COPY web/src ./web/src
RUN npm run build

# 2) runtime: production dependencies only, the server, the official base and the built interface
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=5180 DATA_DIR=/data
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY server.js ./
COPY src ./src
COPY data ./data
COPY docs ./docs
COPY LICENSE NOTICE ./
COPY --from=construcao /app/web/dist ./web/dist
# the data volume belongs to the unprivileged user (a named volume copies this owner on first use)
RUN mkdir -p /data && chown node:node /data
VOLUME ["/data"]
USER node
EXPOSE 5180
# follows PORT when it is overridden (docker run -e PORT=...)
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5180)+'/api/saude').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "server.js"]
