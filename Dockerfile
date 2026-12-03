FROM node:24-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=5188 DB_PATH=/data/sportsin.db
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --chown=node:node server.cjs school.cjs data-utils.js pdf-export.cjs index.html style.css app.js auth.js ./
COPY --chown=node:node assets ./assets
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 5188
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 CMD node -e "fetch('http://127.0.0.1:5188/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.cjs"]
