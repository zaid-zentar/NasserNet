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

const AdminLayout = lazy(() => import('@/layouts/AdminLayout'))
const LoginPage = lazy(() => import('@/pages/admin/LoginPage'))
const DashboardPage = lazy(() => import('@/pages/admin/DashboardPage'))
const OrdersPage = lazy(() => import('@/pages/admin/OrdersPage'))
const ProductsPage = lazy(() => import('@/pages/admin/ProductsPage'))
const ProductFormPage = lazy(() => import('@/pages/admin/ProductFormPage'))
const CategoriesPage = lazy(() => import('@/pages/admin/CategoriesPage'))
const ReviewsPage = lazy(() => import('@/pages/admin/ReviewsPage'))
const SettingsPage = lazy(() => import('@/pages/admin/SettingsPage'))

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
      { path: 'about', element: <AboutPage /> },
      { path: 'contact', element: <ContactPage /> },
      { path: 'privacy', element: <LegalPage doc="privacy" /> },
      { path: 'terms', element: <LegalPage doc="terms" /> },
      { path: 'returns', element: <LegalPage doc="returns" /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  { path: 'admin/login', element: <LoginPage />, errorElement: <RouteError /> },
  {
    path: 'admin',
    element: <AdminLayout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'orders', element: <OrdersPage /> },
      { path: 'products', element: <ProductsPage /> },
      { path: 'products/new', element: <ProductFormPage /> },
      { path: 'products/:id', element: <ProductFormPage /> },
      { path: 'categories', element: <CategoriesPage /> },
      { path: 'reviews', element: <ReviewsPage /> },
      { path: 'settings', element: <SettingsPage /> },
    ],
  },
]

const router = createBrowserRouter(routes)

export default function App() {
  return <RouterProvider router={router} />
}
