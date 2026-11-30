import { safeStorage } from 'electron'
import type { EncryptionBackend } from '@shared/ipc'

export interface SecureStorage {
  isAvailable(): boolean
  backend(): EncryptionBackend
  encrypt(plain: string): Buffer
  decrypt(blob: Buffer): string
}

/**
 * `safeStorage` d'Electron : DPAPI (Windows), Trousseau (macOS).
 */
export function electronSecureStorage(): SecureStorage {
  return {
    isAvailable() {
      if (!safeStorage.isEncryptionAvailable()) return false
      if (
        process.platform === 'linux' &&
        safeStorage.getSelectedStorageBackend() === 'basic_text'
      ) {
        return false
      }
      return true
    },
    backend() {
      if (!this.isAvailable()) return 'fallback'
      if (process.platform === 'win32') return 'dpapi'
      if (process.platform === 'darwin') return 'keychain'
      return 'fallback'
    },
    encrypt: (plain) => safeStorage.encryptString(plain),
    decrypt: (blob) => safeStorage.decryptString(blob),
  }
}
