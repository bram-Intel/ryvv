const fs = require("node:fs");
const path = require("node:path");
const baseConfig = require("./app.json").expo;

const androidServicesFile =
  process.env.GOOGLE_SERVICES_JSON ||
  (fs.existsSync(path.join(__dirname, "google-services.json"))
    ? "./google-services.json"
    : undefined);

const iosServicesFile =
  process.env.GOOGLE_SERVICE_INFO_PLIST ||
  (fs.existsSync(path.join(__dirname, "GoogleService-Info.plist"))
    ? "./GoogleService-Info.plist"
    : undefined);

module.exports = {
  ...baseConfig,
  android: {
    ...baseConfig.android,
    ...(androidServicesFile ? { googleServicesFile: androidServicesFile } : {})
  },
  ios: {
    ...baseConfig.ios,
    ...(iosServicesFile ? { googleServicesFile: iosServicesFile } : {})
  }
};
