const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, "../..");

// Only run Sentry's debug-ID/sourcemap serializer on EAS/CI/production builds so local Expo Go stays fast.
const useSentryMetro = Boolean(
  process.env.EAS_BUILD || process.env.CI || process.env.NODE_ENV === "production"
);
const config = useSentryMetro
  ? require("@sentry/react-native/metro").getSentryExpoConfig(projectRoot)
  : getDefaultConfig(projectRoot);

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
