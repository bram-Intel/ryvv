const fs = require("node:fs");
const path = require("node:path");
const { withSentry } = require("@sentry/react-native/expo");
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

const androidMapsKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY;
const iosMapsKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_IOS_KEY;

const config = {
  ...baseConfig,
  android: {
    ...baseConfig.android,
    ...(androidServicesFile ? { googleServicesFile: androidServicesFile } : {}),
    ...(androidMapsKey
      ? {
          config: {
            ...(baseConfig.android?.config ?? {}),
            googleMaps: { apiKey: androidMapsKey }
          }
        }
      : {})
  },
  ios: {
    ...baseConfig.ios,
    ...(iosServicesFile ? { googleServicesFile: iosServicesFile } : {}),
    ...(iosMapsKey
      ? {
          config: {
            ...(baseConfig.ios?.config ?? {}),
            googleMapsApiKey: iosMapsKey
          }
        }
      : {})
  }
};

module.exports = withSentry(config, {
  url: "https://sentry.io/",
  organization: "ryvv-jv",
  project: "ryvv-driver"
});
