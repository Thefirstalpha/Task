import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, type vi } from 'vitest'
import { DEFAULT_SETTINGS, type SettingsPatch } from '@shared/settings'
import { useSettingsStore } from '../../stores/settings'
import { createFakeTaskApi } from '../../test/fake-api'
import SettingsPage from './SettingsPage'

describe('SettingsPage', () => {
  let updateMock: ReturnType<
    typeof vi.fn<(patch: SettingsPatch) => Promise<typeof DEFAULT_SETTINGS>>
  >

  beforeEach(() => {
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS }, ready: true })
    const { api, updateSettings } = createFakeTaskApi()
    updateMock = updateSettings
    Object.defineProperty(window, 'task', { value: api, configurable: true })
  })

  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
  })

  it('affiche le statut SQLCipher et permet de changer thème et protection', async () => {
    render(<SettingsPage />)

    await waitFor(() => {
      expect(screen.getByText('0.1.0')).toBeInTheDocument()
      expect(screen.getByText(/SQLCipher \+ DPAPI Windows/i)).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Sombre' }))
    await waitFor(() => {
      expect(updateMock).toHaveBeenCalledWith({ theme: 'dark' })
    })

    fireEvent.click(screen.getByRole('switch', { name: /captures et partages/i }))
    await waitFor(() => {
      expect(updateMock).toHaveBeenCalledWith({ contentProtection: true })
    })
  })

  it('affiche un avertissement si les rappels sont actifs et la détection Teams inconnue', async () => {
    useSettingsStore.setState({
      settings: { ...DEFAULT_SETTINGS, taskReminders: true },
      ready: true,
    })
    const { api } = createFakeTaskApi({
      reminders: {
        onOpenTask: () => () => undefined,
        getTeamsSharingStatus: async () => Promise.resolve('unknown'),
      },
    })
    Object.defineProperty(window, 'task', { value: api, configurable: true })

    render(<SettingsPage />)

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/détection du partage d’écran Teams/i)
    })
  })
})
