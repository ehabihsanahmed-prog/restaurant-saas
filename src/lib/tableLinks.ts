import { Platform } from 'react-native';

export function getTableMenuUrl(tableCode: string): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const currentPath = window.location.pathname.replace(/\/+$/, '');
    const basePath = currentPath === '/index.html' ? '' : currentPath;
    const url = new URL(`${basePath}/`, window.location.origin);
    url.searchParams.set('table', tableCode);
    return url.toString();
  }
  return `restaurant-saas://menu?table=${encodeURIComponent(tableCode)}`;
}
