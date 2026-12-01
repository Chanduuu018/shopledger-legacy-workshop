import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  use: {baseURL:'http://127.0.0.1:4173'},
  webServer:[{command:'npm run dev -- --port 4173 --strictPort --bypass-lock',url:'http://127.0.0.1:4173',env:{VITE_SUPABASE_URL:'',VITE_SUPABASE_PUBLISHABLE_KEY:''}},
    {command:'npm run build:sites && node tests/serve-worker.mjs', url:'http://127.0.0.1:4174/api/queue'},
  ],
});
