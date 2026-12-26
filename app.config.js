// Dynamic Expo config — switches the app between LIVE and TEST by EAS build profile.
//
//   LIVE  (default — APP_VARIANT unset, i.e. the "production"/"preview" profiles):
//         "Nabbit", com.leadco.marketplace, https://www.nabbitmarketplace.com,
//         live Supabase.
//
//   TEST  (APP_VARIANT=test — the "test" profile in eas.json):
//         "Nabbit Test", com.leadco.marketplace.test,
//         https://test.nabbitmarketplace.com, TEST Supabase (irdbeukhavwfmiqbsile).
//         Different bundle id + scheme so it installs SIDE-BY-SIDE with live.
//
// The static values live in app.json; this file overlays env-specific public keys.
//
// Android Maps: react-native-maps 1.27 reads plugins[].androidGoogleMapsApiKey
// (NOT googleMapsApiKey). An empty/missing value REMOVES
// com.google.android.geo.API_KEY from AndroidManifest.xml, which crashes MapView.
// Set EAS env GOOGLE_MAPS_API_KEY on the production environment (and
// TEST_GOOGLE_MAPS_API_KEY on the test environment if a test Android build is made).
//
// Stripe: StripeProvider skips native init when extra.stripePublishableKey is blank.
// Set EAS env STRIPE_PUBLISHABLE_KEY (pk_live_…) on production and
// TEST_STRIPE_PUBLISHABLE_KEY (pk_test_…) on test. The live/test publishable keys
// already live on the matching Vercel projects as NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY.

const {
  stripePublishableKey,
  googleMapsApiKey,
  withMapsPlugin,
} = require('./configKeys');

const IS_TEST = process.env.APP_VARIANT === 'test';

function withPublicKeys(config, { isTest }) {
  const mapsKey = googleMapsApiKey({
    isTest,
    env: process.env,
    extraKey: config.extra?.googleMapsApiKey,
  });
  const stripeKey = stripePublishableKey({
    isTest,
    env: process.env,
    extraKey: config.extra?.stripePublishableKey,
  });

  return {
    ...config,
    android: {
      ...config.android,
      config: {
        ...(config.android?.config ?? {}),
        googleMaps: {
          ...(config.android?.config?.googleMaps ?? {}),
          apiKey: mapsKey,
        },
      },
    },
    plugins: withMapsPlugin(config.plugins, mapsKey),
    extra: {
      ...config.extra,
      googleMapsApiKey: mapsKey,
      stripePublishableKey: stripeKey,
    },
  };
}

module.exports = ({ config }) => {
  if (!IS_TEST) return withPublicKeys(config, { isTest: false });

  const testConfig = {
    ...config,
    name: 'Nabbit Test',
    scheme: 'leadcotest', // distinct so it doesn't collide with the live app's deep links
    ios: {
      ...config.ios,
      bundleIdentifier: 'com.leadco.marketplace.test',
    },
    android: {
      ...config.android,
      package: 'com.leadco.marketplace.test',
      // The live google-services.json is tied to com.leadco.marketplace, so drop
      // it for the TEST package (a test Android build would otherwise fail
      // validation). Test builds just won't have FCM push until a test Firebase
      // app is added — fine, we don't build test Android today.
      googleServicesFile: undefined,
    },
    extra: {
      ...config.extra,
      apiBaseUrl: 'https://test.nabbitmarketplace.com',
      supabaseUrl: 'https://irdbeukhavwfmiqbsile.supabase.co',
      // Public anon key for the TEST Supabase project — injected by the "test"
      // EAS profile (eas.json → env.TEST_SUPABASE_ANON_KEY).
      supabaseAnonKey: process.env.TEST_SUPABASE_ANON_KEY,
    },
  };

  return withPublicKeys(testConfig, { isTest: true });
};
