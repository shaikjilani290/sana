/**
 * PM2 process file for the Sana EIC platform.
 *
 *   pm2 start ecosystem.config.cjs
 *   pm2 save
 *
 * Run the backend build and the frontend build before starting.
 */
module.exports = {
  apps: [
    {
      name: 'sana-eic-api',
      cwd: './backend',
      script: 'dist/main.js',
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
      },
      max_memory_restart: '512M',
      autorestart: true,
      out_file: './logs/api-out.log',
      error_file: './logs/api-error.log',
      time: true,
    },
    {
      name: 'sana-eic-web',
      cwd: './frontend',
      script: 'node_modules/vite/bin/vite.js',
      args: 'preview --host 127.0.0.1 --port 5173 --strictPort',
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
      },
      max_memory_restart: '256M',
      autorestart: true,
      out_file: './logs/web-out.log',
      error_file: './logs/web-error.log',
      time: true,
    },
  ],
};
