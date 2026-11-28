# The public demo's image (care-messages.johnmark.tech). Built by GitHub
# Actions (.github/workflows/image.yml), never on the server.
FROM node:22-bookworm-slim
ENV CI=true
RUN corepack enable && apt-get update -qq && apt-get install -y -qq --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY web/package.json web/pnpm-lock.yaml web/pnpm-workspace.yaml web/
RUN pnpm --dir web install --frozen-lockfile
COPY . .
RUN pnpm --dir web build && rm -rf web/node_modules
RUN useradd --system --uid 10001 app && chown -R app /app
USER app
ENV BIND_ADDR=0.0.0.0:3000 FHIR_URL=http://127.0.0.1:8080/fhir
EXPOSE 3000
ENTRYPOINT ["deploy/start.sh"]
