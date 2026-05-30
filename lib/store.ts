import { create } from 'zustand';
import { CartItem, MenuItem, Profile } from './types';
import { Session } from '@supabase/supabase-js';

interface AppState {
  // Auth
  session: Session | null | undefined;
  profile: Profile | null;
  authInitialized: boolean;
  isPerformingLogin: boolean;
  setSession: (session: Session | null | undefined) => void;
  setProfile: (profile: Profile | null) => void;
  setAuthInitialized: (initialized: boolean) => void;

  // Cart
  cart: CartItem[];
  addToCart: (item: MenuItem) => void;
  removeFromCart: (itemId: string) => void;
  updateQuantity: (itemId: string, quantity: number) => void;
  clearCart: () => void;
  getCartTotal: () => number;
  getCartCount: () => number;
  getDeliveryCharge: () => number;
  getPackagingCharge: () => number;
  getGrandTotal: () => number;

  // Session Conflict Modal State
  sessionConflictVisible: boolean;
  sessionConflictResolve: ((continueSession: boolean) => void) | null;
  showSessionConflict: () => Promise<boolean>;
}

export const useAppStore = create<AppState>((set, get) => ({
  // Auth
  session: undefined,
  profile: null,
  authInitialized: false,
  isPerformingLogin: false,
  setSession: (session) => set({ session }),
  setProfile: (profile) => set({ profile }),
  setAuthInitialized: (authInitialized) => set({ authInitialized }),

  // Cart
  cart: [],

  addToCart: (item: MenuItem) => {
    const cart = get().cart;
    const existing = cart.find((c) => c.menuItem.id === item.id);
    if (existing) {
      set({
        cart: cart.map((c) =>
          c.menuItem.id === item.id
            ? { ...c, quantity: c.quantity + 1 }
            : c
        ),
      });
    } else {
      set({ cart: [...cart, { menuItem: item, quantity: 1 }] });
    }
  },

  removeFromCart: (itemId: string) => {
    set({ cart: get().cart.filter((c) => c.menuItem.id !== itemId) });
  },

  updateQuantity: (itemId: string, quantity: number) => {
    if (quantity <= 0) {
      get().removeFromCart(itemId);
      return;
    }
    set({
      cart: get().cart.map((c) =>
        c.menuItem.id === itemId ? { ...c, quantity } : c
      ),
    });
  },

  clearCart: () => set({ cart: [] }),

  getCartTotal: () => {
    return get().cart.reduce(
      (total, item) => total + item.menuItem.price * item.quantity,
      0
    );
  },

  getCartCount: () => {
    return get().cart.reduce((count, item) => count + item.quantity, 0);
  },

  getDeliveryCharge: () => {
    const total = get().getCartTotal();
    if (total === 0) return 0;
    return total >= 299 ? 0 : 30;
  },

  getPackagingCharge: () => {
    return get().cart.reduce(
      (total, item) => total + (item.menuItem.packaging_charge ?? 0) * item.quantity,
      0
    );
  },

  getGrandTotal: () => {
    return get().getCartTotal() + get().getDeliveryCharge() + get().getPackagingCharge();
  },

  sessionConflictVisible: false,
  sessionConflictResolve: null,
  showSessionConflict: () => {
    return new Promise<boolean>((resolve) => {
      set({
        sessionConflictVisible: true,
        sessionConflictResolve: (continueSession: boolean) => {
          set({ sessionConflictVisible: false, sessionConflictResolve: null });
          resolve(continueSession);
        }
      });
    });
  },
}));
