module.exports = {
  apps: [
    {
      name: "wa-gateway-2026rev01",          // nama service di PM2
      script: "app.js",          // entry point aplikasi
      exec_mode: "fork",
      instances: 1,                // cukup 1 (multi-session WA tetap jalan di 1 instance)
      autorestart: true,           // restart kalau crash
      watch: false,                // jangan auto-reload file di production
      max_restarts: 15,            // maksimal 15x restart berturut-turut
      restart_delay: 5000,         // jeda 5 detik antar restart
      exp_backoff_restart_delay: 100, // exponential backoff (100ms, 200ms, 400ms, dst)
      env: {
        NODE_ENV: "production",
        PORT: 43400
      },
      error_file: "./logs/wa-gateway-error.log",  // log error
      out_file: "./logs/wa-gateway-out.log",      // log output normal
      merge_logs: true,                           // gabungkan log kalau cluster
      time: true                                  // tambahkan timestamp di log
    }
  ]
};
