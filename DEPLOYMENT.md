# Deployment

Target: one Linux server with MySQL 8, Node.js 18+ and nginx.

## 1. Prepare the server

```bash
sudo apt update
sudo apt install -y nginx mysql-server
# Node 20 LTS
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2
```

## 2. Create the database

```sql
CREATE DATABASE sana-eic CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'sana-eic-app'@'localhost' IDENTIFIED BY 'strong-password';
GRANT ALL PRIVILEGES ON sana-eic.* TO 'sana-eic-app'@'localhost';
FLUSH PRIVILEGES;
```

## 3. Upload and build the code

```bash
sudo mkdir -p /var/www/sana-eic && sudo chown $USER /var/www/sana-eic
# copy the project files here (git clone or scp)

cd /var/www/sana-eic/backend
npm ci
cp .env.example .env
# edit .env: NODE_ENV=production, DB_*, JWT_SECRET, BANK_ENCRYPTION_KEY, PUBLIC_APP_URL, CORS_ORIGINS
npm run migration:run
npm run build

cd ../frontend
npm ci
# VITE_API_URL is not needed: nginx proxies /api to the backend
npm run build
```

Production `.env` must have:

```
NODE_ENV=production
PORT=3000
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USERNAME=sana-eic-app
DB_PASSWORD=...
DB_DATABASE=sana-eic
JWT_SECRET=<at least 32 random characters>
JWT_ACCESS_TTL=30m
JWT_REFRESH_TTL_DAYS=7
BANK_ENCRYPTION_KEY=<64 hex characters>
PUBLIC_APP_URL=https://your-domain.example
CORS_ORIGINS=https://your-domain.example
REAL_MONEY_PAYOUTS_ENABLED=false
```

In production the API refuses to start when `JWT_SECRET` is shorter than 32 characters.

## 4. Create the first administrator

The seeder is development-only. For production, create the admin once with a small script that uses the
same `users` table rules (bcrypt hash, role `SUPER_ADMIN`, status `ACTIVE`). Do not run `npm run seed`.

## 5. Start with PM2

From the project root:

```bash
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

`ecosystem.config.cjs` runs the API on port 3000 and serves the built frontend with `vite preview` on
port 5173 for internal use.

## 6. nginx

```bash
sudo cp deploy/nginx.conf.example /etc/nginx/sites-available/sana-eic
sudo ln -s /etc/nginx/sites-available/sana-eic /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

Replace `your-domain.example` in the file. Then add TLS:

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.example
```

## 7. Checks after deploy

```bash
curl -s https://your-domain.example/health
curl -s https://your-domain.example/ready
curl -s -o /dev/null -w "%{http_code}\n" https://your-domain.example/api/docs
pm2 logs sana-eic-api --lines 50
```

## 8. Docker fallback

`deploy/docker-compose.yml` starts MySQL 8, the API and a static frontend container. Use it only as a
fallback or for a staging machine. Build the API image from `backend/` and the frontend from `frontend/`.
Run migrations inside the API container before the first start:

```bash
docker compose -f deploy/docker-compose.yml run --rm api npm run migration:run
docker compose -f deploy/docker-compose.yml up -d
```

## Backup and restore

```bash
mysqldump -u sana-eic-app -p --single-transaction sana-eic > backup-$(date +%F).sql
mysql -u sana-eic-app -p sana-eic < backup-2026-12-13.sql
```

Schedule the dump with cron and copy it off the server. The wallet ledger and audit log are the most
important tables for reconciliation.

## Safety

- Keep `REAL_MONEY_PAYOUTS_ENABLED=false` until finance staff are trained and payouts are tested.
- Rotate `BANK_ENCRYPTION_KEY` only with a planned re-encryption, because existing bank numbers use it.
- Restrict `/api/docs` to internal access in production if the API is public.
