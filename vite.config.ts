import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "/irena/",
  test: {
    environment: "node",
  },
});
