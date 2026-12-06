# Build from the repository root:  docker build -f apps/server/Dockerfile -t pokerpal-server .
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY packages/engine packages/engine
COPY apps/server apps/server
RUN echo '{"name":"pokerpal-server-image","private":true,"workspaces":["packages/engine","apps/server"]}' > package.json \
 && npm install --workspace=@pokerpal/server --omit=dev --no-audit --no-fund
WORKDIR /app/apps/server
EXPOSE 8080
CMD ["npx", "tsx", "src/index.ts"]
