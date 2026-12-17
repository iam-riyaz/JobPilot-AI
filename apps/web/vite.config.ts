import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig(({ mode }) => {
  const url = new URL(
    loadEnv(mode, process.cwd(), "API_ORIGIN").API_ORIGIN ??
      "http://127.0.0.1:3000",
  );
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw Error("Invalid API origin");
  return {
    plugins: [
      react(),
      tailwind(),
      mode === "portfolio" && {
        name: "portfolio-entry",
        transformIndexHtml: {
          order: "pre",
          handler: (html: string) =>
            html.replace("/src/main.tsx", "/src/portfolio.tsx"),
        },
      },
    ],
    server: { proxy: { "/api": url.origin } },
  };
});
