import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Integration suites share live PostGIS/Redis state (e.g. Lagos pricing_mode toggles)
    fileParallelism: false
  }
});
