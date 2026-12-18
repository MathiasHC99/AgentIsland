FROM node:24-bookworm-slim
RUN npm install -g @openai/codex@0.178.0 && codex --version
WORKDIR /agent
COPY docker/entry.mjs src/runner/result.schema.json ./
ENV HOME=/home/node CODEX_HOME=/home/node/.codex CODEX_OSS_BASE_URL=http://127.0.0.1:11434/v1
USER node
ENTRYPOINT ["node","/agent/entry.mjs"]
