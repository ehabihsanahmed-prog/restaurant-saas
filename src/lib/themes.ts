export type RestaurantTheme = {
  id: 'ember' | 'saffron' | 'garden';
  label: string;
  background: string;
  surface: string;
  surfaceRaised: string;
  text: string;
  muted: string;
  accent: string;
  accentText: string;
  border: string;
  softAccent: string;
};

export const restaurantThemes: RestaurantTheme[] = [
  { id: 'ember', label: 'Ember', background: '#0B0908', surface: '#15110F', surfaceRaised: '#1E1713', text: '#F5E7D9', muted: '#B39A84', accent: '#F39A58', accentText: '#24150C', border: '#49301F', softAccent: '#2B1D14' },
  { id: 'saffron', label: 'Saffron', background: '#FFF8F0', surface: '#FFFFFF', surfaceRaised: '#F7EADD', text: '#30241C', muted: '#78695E', accent: '#C86532', accentText: '#FFFFFF', border: '#E8D9CA', softAccent: '#F4E5D2' },
  { id: 'garden', label: 'Garden', background: '#0D1714', surface: '#14221D', surfaceRaised: '#1B2D25', text: '#E8F1EB', muted: '#A5B7AA', accent: '#8AC49A', accentText: '#102018', border: '#31473A', softAccent: '#203329' },
];

export function getRestaurantTheme(id: string | null | undefined): RestaurantTheme {
  return restaurantThemes.find((theme) => theme.id === id) ?? restaurantThemes[0];
}
