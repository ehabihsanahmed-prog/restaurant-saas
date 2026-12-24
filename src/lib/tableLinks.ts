import { Platform } from 'react-native';

export function getTableMenuUrl(tableCode: string): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const url = new URL('/', window.location.origin);
    url.searchParams.set('table', tableCode);
    return url.toString();
  }
  return `restaurant-saas://menu?table=${encodeURIComponent(tableCode)}`;
}
