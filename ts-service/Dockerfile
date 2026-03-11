FROM node:22-alpine

WORKDIR /app

COPY package*.json ./

RUN npm install

COPY . .

RUN npm run build && ls -la dist/

EXPOSE 3000

CMD ["sh", "-c", "npm run migration:run && node dist/src/main"]
