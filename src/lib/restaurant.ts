import { supabase } from './supabase';
import type { MenuItem } from '../types/restaurant';

type PublicMenuRow = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  category: string;
};

export async function getPublicMenu(tableCode: string): Promise<MenuItem[] | null> {
  if (!supabase) return null;

  const { data, error } = await supabase.rpc('get_public_menu_for_table', {
    p_table_code: tableCode,
  });

  if (error) {
    console.warn('Could not load the restaurant menu:', error.message);
    return null;
  }

  return (data as PublicMenuRow[]).map((item) => ({
    ...item,
    description: item.description ?? '',
    price: Number(item.price),
  }));
}
