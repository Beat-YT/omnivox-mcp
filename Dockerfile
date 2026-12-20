FROM node:22-slim

# Install Chromium dependencies required by Puppeteer
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    fonts-liberation \
    libasound2 \
    libatk-bridge2.0-0 \
    libatk1.0-0 \
    libcups2 \
    libdbus-1-3 \
    libdrm2 \
    libgbm1 \
    libgtk-3-0 \
    libnspr4 \
    libnss3 \
    libx11-xcb1 \
    libxcomposite1 \
    libxdamage1 \
    libxfixes3 \
    libxrandr2 \
    libxshmfence1 \
    xdg-utils \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

# must use this for puppeteer to work in docker
ENV BROWSER_LAUNCH_ARGS="--no-sandbox --disable-setuid-sandbox"

EXPOSE 3000

CMD ["node", "--import", "tsx", "src/index.js", "--http"]
# node --import tsx src/index.js --http