# Dockerfile - Imagem ultra leve Node.js 22 Alpine (100% Offline e autossuficiente)
FROM node:22-alpine

# Fuso horário do Brasil: mantém as datas iguais às do navegador do lojista.
# Sem isso, uma venda às 22h vira 01h do dia seguinte e some dos relatórios "de hoje".
RUN apk add --no-cache tzdata
ENV TZ=America/Sao_Paulo

WORKDIR /app

# Cria diretório de dados persistentes para o SQLite
RUN mkdir -p /app/data && chown -R node:node /app

# Copia a aplicação
COPY --chown=node:node package.json ./
COPY --chown=node:node server ./server
COPY --chown=node:node public ./public
COPY --chown=node:node src ./src

ENV NODE_ENV=production
ENV PORT=3000
ENV DATA_DIR=/app/data

USER node

EXPOSE 3000

VOLUME ["/app/data"]

CMD ["node", "server/index.js"]
