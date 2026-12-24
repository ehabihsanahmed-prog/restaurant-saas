export type MenuItem = {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  isAvailable?: boolean;
  preparationMinutes?: number;
  mediaUrl?: string;
  mediaType?: 'image' | 'video';
};

export type CartItem = MenuItem & {
  quantity: number;
};
