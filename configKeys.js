// Shared by app.config.js (EAS prebuild) and unit tests.
// Public client keys only — never put secret keys here.

function nonempty(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : '';
}

function stripePublishableKey({ isTest, env, extraKey }) {
  const fromEnv = isTest
    ? nonempty(env.TEST_STRIPE_PUBLISHABLE_KEY) || nonempty(env.EXPO_PUBLIC_TEST_STRIPE_PUBLISHABLE_KEY)
    : nonempty(env.STRIPE_PUBLISHABLE_KEY) || nonempty(env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY);
  const key = fromEnv || nonempty(extraKey);
  if (!key) return '';
  if (isTest && !key.startsWith('pk_test_')) return '';
  if (!isTest && !key.startsWith('pk_live_') && !key.startsWith('pk_test_')) return '';
  return key;
}

function googleMapsApiKey({ isTest, env, extraKey }) {
  const fromEnv = isTest
    ? nonempty(env.TEST_GOOGLE_MAPS_API_KEY) || nonempty(env.GOOGLE_MAPS_API_KEY)
    : nonempty(env.GOOGLE_MAPS_API_KEY) || nonempty(env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY);
  return fromEnv || nonempty(extraKey);
}

function withMapsPlugin(plugins, androidGoogleMapsApiKey) {
  const list = Array.isArray(plugins) ? plugins.map((entry) => {
    if (entry === 'react-native-maps') {
      return ['react-native-maps', { androidGoogleMapsApiKey: androidGoogleMapsApiKey || '' }];
    }
    if (Array.isArray(entry) && entry[0] === 'react-native-maps') {
      const prev = entry[1] && typeof entry[1] === 'object' ? entry[1] : {};
      return ['react-native-maps', { ...prev, androidGoogleMapsApiKey: androidGoogleMapsApiKey || '' }];
    }
    return entry;
  }) : plugins;
  return list;
}

module.exports = {
  nonempty,
  stripePublishableKey,
  googleMapsApiKey,
  withMapsPlugin,
};
