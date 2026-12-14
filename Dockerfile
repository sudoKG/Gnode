FROM node:24-bookworm-slim
WORKDIR /opt/gnode
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts && mkdir /data && chown node:node /data
COPY core/ core/
COPY host/ host/
ENV GNODE_DATA=/data
USER node
EXPOSE 45821/tcp
CMD ["node","host/index.cjs"]
