export interface Category {
  id: string;
  name: string;
  icon: string;
  display_order: number;
  is_active: boolean;
}

export interface MenuItem {
  id: string;
  name: string;
  description: string;
  price: number;
  image_url: string;
  category_id: string;
  is_veg: boolean;
  is_available: boolean;
  is_bestseller: boolean;
  is_todays_special: boolean;
  spice_level: number;
  prep_time_mins: number;
  stock_limit?: number | null;
  packaging_charge?: number;
}

export interface CartItem {
  menuItem: MenuItem;
  quantity: number;
}

export interface Order {
  id: string;
  user_id: string;
  customer_name: string;
  customer_phone: string;
  delivery_address: string;
  payment_method: 'cod' | 'upi';
  subtotal: number;
  delivery_charge: number;
  packaging_charge: number;
  total: number;
  status: 'received' | 'preparing' | 'packed' | 'out_for_delivery' | 'delivered' | 'cancelled';
  notes?: string;
  estimated_delivery_mins: number;
  created_at: string;
  updated_at: string;
  order_items?: OrderItem[];
}

export interface OrderItem {
  id: string;
  order_id: string;
  menu_item_id: string;
  item_name: string;
  item_price: number;
  quantity: number;
  subtotal: number;
}

export interface Profile {
  id: string;
  full_name: string;
  phone: string;
  address: string;
  role: 'customer' | 'admin';
  avatar_url?: string;
  created_at?: string;
}
