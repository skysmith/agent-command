import { defineConfig } from "vite";
import { access, cp } from "node:fs/promises";

const servicePort = Number.parseInt(process.env.AGENT_COMMAND_SERVICE_PORT ?? "3228", 10);
const clientPort = Number.parseInt(process.env.AGENT_COMMAND_CLIENT_PORT ?? "5178", 10);

export default defineConfig({
  plugins: [
    {
      name: "agent-command-generated-assets",
      async closeBundle() {
        try {
          await access("assets/generated");
        } catch {
          return;
        }
        await cp("assets/generated", "dist/assets/generated", { recursive: true, force: true });
      }
    }
  ],
  build: {
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: {
          phaser: ["phaser"]
        }
      }
    }
  },
  server: {
    host: "0.0.0.0",
    port: clientPort,
    proxy: {
      "/api": {
        target: `http://127.0.0.1:${servicePort}`,
        changeOrigin: true
      },
      "/events": {
        target: `ws://127.0.0.1:${servicePort}`,
        ws: true
      }
    }
  }
});
