import { supabase } from './supabase';

export type RestaurantTable = {
  id: string;
  table_number: string;
  public_code: string;
};

export async function getRestaurantTables(): Promise<RestaurantTable[]> {
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('dining_tables')
    .select('id, table_number, public_code')
    .eq('is_active', true)
    .order('table_number');

  if (error) {
    console.warn('Could not load restaurant tables:', error.message);
    return [];
  }

  return data ?? [];
}
