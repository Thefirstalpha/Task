import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import { clearAllDrafts } from '../lib/form-draft'

afterEach(() => {
  cleanup()
  clearAllDrafts()
})
