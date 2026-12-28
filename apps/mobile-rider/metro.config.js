const path = require("path");
const { getSentryExpoConfig } = require("@sentry/react-native/metro");

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, "../..");

const config = getSentryExpoConfig(projectRoot);

// Watch only the workspace packages consumed by mobile apps (avoids crawling .next / api / .git on Windows)
config.watchFolders = [
  path.resolve(monorepoRoot, "packages/mobile-core"),
  path.resolve(monorepoRoot, "packages/shared"),
  path.resolve(monorepoRoot, "packages/ui-tokens")
];

config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(monorepoRoot, "node_modules")
];

config.resolver.unstable_enableSymlinks = true;
config.resolver.unstable_enablePackageExports = true;

module.exports = config;
