# POORIWALA 🍛

A modern, high-performance mobile application for ordering delicious Pooris and Sabzi, built with React Native, Expo, Supabase, and Zustand.

This app features a polished, fluid user interface with micro-animations, single-device session authentication, real-time order tracking, and a comprehensive admin panel for order management.

---

## 🚀 Features

### 👤 Authentication & Session Security
- **Supabase Integration**: Secure backend for user accounts and database storage.
- **Google Sign-In**: Native Google Sign-In for friction-free onboarding.
- **Single-Device Session Lock**: Enforces a strict single-session authentication flow. Logs out or prompts the user when a session conflict is detected on another device.

### 🍽️ Ordering Flow
- **Interactive Menu**: Browse available foods, filter by categories, and view detailed descriptions.
- **Dynamic Cart**: Add, modify, or remove items with real-time total updates and a sticky bottom cart bar.
- **Frictionless Checkout**: Address input, delivery details, and order summary.

### 📍 Live Order Tracking
- **OrderStatusTracker**: Visualize the step-by-step progress of your order (Placed, Preparing, Out for Delivery, Delivered) in real-time.

### 👑 Admin Dashboard
- **Management Console**: Dedicated view for store owners to manage current orders, update statuses, view analytics, and manage inventory.

---

## 🛠️ Tech Stack

- **Framework**: [Expo](https://expo.dev/) (SDK 54) & React Native
- **Navigation**: [Expo Router](https://docs.expo.dev/router/introduction/) (File-based routing)
- **Backend / Database**: [Supabase](https://supabase.com/) (PostgreSQL, Auth, Realtime)
- **State Management**: [Zustand](https://github.com/pmndrs/zustand)
- **Styling & Animations**: React Native Reanimated & Expo Linear Gradient
- **Language**: TypeScript

---

## 📂 Project Structure

```bash
poorisabziwala/
├── app/                  # Expo Router navigation pages
│   ├── (tabs)/           # Main tab screens (Home, Menu, Orders, Profile)
│   ├── auth/             # Authentication screens & verification
│   ├── welcome.tsx       # Welcome / onboarding screen
│   ├── signup.tsx        # Account registration
│   ├── cart.tsx          # User shopping cart
│   ├── checkout.tsx      # Checkout processing
│   ├── order-tracking.tsx# Real-time order progress page
│   ├── admin.tsx         # Admin dashboard for managing orders
│   └── _layout.tsx       # Root layout & providers setup
├── components/           # Reusable UI components (FoodCard, CartBar, Trackers, Modals)
├── constants/            # Style theme tokens (Colors, Typography, Layout sizes)
├── lib/                  # Services (Supabase client, Google Auth, state stores)
└── package.json          # Dependencies & execution scripts
```

---

## ⚙️ Setup Instructions

### 1. Prerequisites
Make sure you have Node.js, npm, and Expo CLI installed. You'll also need a Supabase project set up.

### 2. Installation
Clone the repository and install dependencies:
```bash
npm install
```

### 3. Environment Variables
Create a `.env` file in the root directory (do not commit this file to git):
```env
EXPO_PUBLIC_SUPABASE_URL=your_supabase_url
EXPO_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
# ... add other required configuration keys ...
```

### 4. Running the App

Start the Expo Development Server:
```bash
npm run start
```

For platform-specific running:
- **Android**: `npm run android`
- **iOS**: `npm run ios`
- **Web**: `npm run web`

---

## 📄 License
This project is private and proprietary.
