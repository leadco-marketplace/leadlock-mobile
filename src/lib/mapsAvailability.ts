import { Platform } from 'react-native';
import Constants from 'expo-constants';

/** Android MapView crashes without a Google Maps SDK key in the manifest. iOS uses Apple Maps. */
export function androidMapsConfigured(): boolean {
  if (Platform.OS !== 'android') return true;
  const key = String(Constants.expoConfig?.extra?.googleMapsApiKey ?? '').trim();
  return key.length > 0;
}
