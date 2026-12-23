import { lazy } from 'react'
import { createBrowserRouter, RouterProvider, type RouteObject } from 'react-router-dom'

import { RouteError } from '@/components/layout/RouteError'
import ShopLayout from '@/layouts/ShopLayout'

// Route-level code splitting: every page is its own chunk.
const HomePage = lazy(() => import('@/pages/shop/HomePage'))
const ShopPage = lazy(() => import('@/pages/shop/ShopPage'))
const ProductPage = lazy(() => import('@/pages/shop/ProductPage'))
const CartPage = lazy(() => import('@/pages/shop/CartPage'))
const CheckoutPage = lazy(() => import('@/pages/shop/CheckoutPage'))
const OrderSuccessPage = lazy(() => import('@/pages/shop/OrderSuccessPage'))
const TrackPage = lazy(() => import('@/pages/shop/TrackPage'))
const AboutPage = lazy(() => import('@/pages/shop/AboutPage'))
const ContactPage = lazy(() => import('@/pages/shop/ContactPage'))
const LegalPage = lazy(() => import('@/pages/shop/LegalPage'))
const NotFoundPage = lazy(() => import('@/pages/shop/NotFoundPage'))
const WishlistPage = lazy(() => import('@/pages/shop/WishlistPage'))
const LandingPage = lazy(() => import('@/pages/shop/LandingPage'))

const AdminRoot = lazy(() => import('@/components/auth/AdminRoot'))
const AdminLayout = lazy(() => import('@/layouts/AdminLayout'))
const LoginPage = lazy(() => import('@/pages/admin/LoginPage'))
const DashboardPage = lazy(() => import('@/pages/admin/DashboardPage'))
const OrdersPage = lazy(() => import('@/pages/admin/OrdersPage'))
const ProductsPage = lazy(() => import('@/pages/admin/ProductsPage'))
const ProductFormPage = lazy(() => import('@/pages/admin/ProductFormPage'))
const CategoriesPage = lazy(() => import('@/pages/admin/CategoriesPage'))
const ReviewsPage = lazy(() => import('@/pages/admin/ReviewsPage'))
const SettingsPage = lazy(() => import('@/pages/admin/SettingsPage'))
const CallQueuePage = lazy(() => import('@/pages/admin/CallQueuePage'))
const BlacklistPage = lazy(() => import('@/pages/admin/BlacklistPage'))

const routes: RouteObject[] = [
  {
    element: <ShopLayout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'shop', element: <ShopPage /> },
      { path: 'category/:slug', element: <ShopPage /> },
      { path: 'product/:slug', element: <ProductPage /> },
      { path: 'cart', element: <CartPage /> },
      { path: 'checkout', element: <CheckoutPage /> },
      { path: 'order/success/:code', element: <OrderSuccessPage /> },
      { path: 'track', element: <TrackPage /> },
      { path: 'wishlist', element: <WishlistPage /> },
      { path: 'about', element: <AboutPage /> },
      { path: 'contact', element: <ContactPage /> },
      { path: 'privacy', element: <LegalPage doc="privacy" /> },
      { path: 'terms', element: <LegalPage doc="terms" /> },
      { path: 'returns', element: <LegalPage doc="returns" /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  // Ad-campaign landing pages: one product, no navigation, the order form on the page.
  { path: 'lp/:slug', element: <LandingPage />, errorElement: <RouteError /> },
  // Admin: one AuthProvider (and the Firebase chunk) for the login and every
  // admin page; AdminLayout lets only an account with the admin claim in.
  // There is no sign-up route: admins are created in the Firebase console.
  {
    path: 'admin',
    element: <AdminRoot />,
    errorElement: <RouteError />,
    children: [
      { path: 'login', element: <LoginPage /> },
      {
        element: <AdminLayout />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'orders', element: <OrdersPage /> },
          { path: 'calls', element: <CallQueuePage /> },
          { path: 'blacklist', element: <BlacklistPage /> },
          { path: 'products', element: <ProductsPage /> },
          { path: 'products/new', element: <ProductFormPage /> },
          { path: 'products/:id', element: <ProductFormPage /> },
          { path: 'categories', element: <CategoriesPage /> },
          { path: 'reviews', element: <ReviewsPage /> },
          { path: 'settings', element: <SettingsPage /> },
        ],
      },
    ],
  },
]

const router = createBrowserRouter(routes)

export default function App() {
  return <RouterProvider router={router} />
}
