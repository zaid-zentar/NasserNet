import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import App from '@/App'

describe('App', () => {
  it('renders the NasserNet home page', () => {
    render(<App />)

    expect(screen.getByRole('heading', { name: 'NasserNet' })).toBeTruthy()
  })
})
