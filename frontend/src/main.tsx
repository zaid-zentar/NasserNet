import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { LazyMotion, MotionConfig } from 'framer-motion'
import { StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { Toaster } from 'react-hot-toast'

import App from '@/App'
import '@/i18n'
import { captureAttribution } from '@/lib/attribution'
import '@/styles/index.css'

captureAttribution()

const motionFeatures = () => import('@/lib/motionFeatures').then((mod) => mod.default)

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: 1 },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <LazyMotion features={motionFeatures} strict>
        <MotionConfig reducedMotion="user">
          <Suspense fallback={null}>
            <App />
            <Toaster
              position="top-center"
              toastOptions={{
                duration: 3200,
                className:
                  '!rounded-2xl !bg-ink !px-4 !py-3 !text-sm !font-medium !text-white !shadow-drawer',
                success: { iconTheme: { primary: '#0e7a5a', secondary: '#ffffff' } },
              }}
            />
          </Suspense>
        </MotionConfig>
      </LazyMotion>
    </QueryClientProvider>
  </StrictMode>,
)
