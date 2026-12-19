import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig(({ command, mode }) => {
  // Enable self-signed HTTPS only for `npm run dev` (so LAN phone testing supports geolocation).
  // Keep `npm run preview` plain HTTP and `npm run build` clean static output.
  const isDevServer =
    command === 'serve'
    && mode === 'development'
    && process.env.npm_lifecycle_event !== 'preview';

  return {
    base: '/',
    plugins: isDevServer ? [basicSsl()] : [],
    build: {
      outDir: 'dist',
      target: 'es2022',
    },
    worker: {
      format: 'es',
    },
  };
});
