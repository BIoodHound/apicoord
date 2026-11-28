import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { App } from '../App'

// No Tauri runtime in jsdom: stub the event and window APIs the App bootstrap uses.
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(async () => () => {}) }))
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    setTitle: vi.fn(async () => {}),
    destroy: vi.fn(async () => {}),
    onCloseRequested: vi.fn(async () => () => {}),
  }),
}))
// Monaco can't run in jsdom; the lazy editor chunk is replaced by a stub.
vi.mock('../features/editor/EditorPane', () => ({
  EditorPane: () => <section aria-label="Editor">editor</section>,
}))

describe('App', () => {
  it('renders the split layout and status bar', () => {
    render(<App />)
    expect(screen.getByRole('heading')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Editor' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Preview' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: /language/i })).toBeInTheDocument()
  })
})
