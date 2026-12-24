import { supabase } from './supabase';

export type SubscriptionTier = 'normal' | 'pro' | 'premium';
export type SubscriptionStatus = 'active' | 'past_due' | 'paused' | 'cancelled';

export type PlatformRestaurant = {
  id: string;
  name: string;
  subscription_tier: SubscriptionTier;
  subscription_status: SubscriptionStatus;
  subscription_expires_at: string | null;
  created_at: string;
};

export async function getPlatformRestaurants(): Promise<{ rows: PlatformRestaurant[]; error: string | null }> {
  if (!supabase) return { rows: [], error: 'Connect Supabase before opening platform controls.' };
  const { data, error } = await supabase.rpc('platform_admin_list_restaurants');
  if (error) return { rows: [], error: 'Platform access was denied. Check the admin account and apply the subscription migration.' };
  return { rows: (data ?? []) as PlatformRestaurant[], error: null };
}

export async function updatePlatformSubscription(
  restaurantId: string,
  tier: SubscriptionTier,
  status: SubscriptionStatus,
  expiresAt: string | null,
): Promise<string | null> {
  if (!supabase) return 'Connect Supabase before updating a subscription.';
  const { error } = await supabase.rpc('platform_admin_update_subscription', {
    p_restaurant_id: restaurantId,
    p_tier: tier,
    p_status: status,
    p_expires_at: expiresAt,
  });
  return error ? 'Could not save this subscription. Check platform admin access and try again.' : null;
}
