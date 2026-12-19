FROM oven/bun:1

WORKDIR /app

COPY package.json tsconfig.json ./
COPY src ./src

RUN mkdir -p /data/worlds

ENV HOST=0.0.0.0
ENV PORT=3000
ENV UPLOAD_DIR=/data/worlds

EXPOSE 3000

CMD ["bun", "run", "start"]
