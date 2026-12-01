import { defineConfig } from 'vite';
import { copyFile, mkdir } from 'node:fs/promises';
export default defineConfig({plugins:[{name:'staff-entry', async closeBundle(){
  await mkdir('dist/staff',{recursive:true});
  await copyFile('dist/index.html','dist/staff/index.html');
}}]});
