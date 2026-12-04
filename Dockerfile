# LyrClick 飞牛 NAS / Docker 部署
#
# 说明：这个应用本身很轻 —— 分词和发音都在云端（方舟 + 火山），
# 容器只负责静态页面 + 转发两个接口，所以任何 x86_64 / ARM64 的 NAS 都能跑。
#
# 国内直连 Docker Hub 会超时，用加速镜像地址。
# 如果这个源以后不可用，换成 dockerproxy.net 或 docker.m.daocloud.io 即可。
ARG NODE_IMAGE=docker.1ms.run/library/node:20-alpine
FROM ${NODE_IMAGE}

WORKDIR /app

# 本项目零依赖（不用 npm install），直接把代码拷进去。
# 注意：不拷 api/ —— 那是 Vercel Edge Function，容器里跑的是 server.mjs，用不到。
COPY server.mjs package.json index.html ./
COPY lib ./lib

ENV NODE_ENV=production
EXPOSE 8787

# 健康检查：容器自己会报告状态
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8787/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.mjs"]
