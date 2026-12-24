export type MenuItem = {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  isAvailable?: boolean;
  preparationMinutes?: number;
};

export type CartItem = MenuItem & {
  quantity: number;
};
