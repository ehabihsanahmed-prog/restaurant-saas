export type MenuItem = {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
};

export type CartItem = MenuItem & {
  quantity: number;
};
