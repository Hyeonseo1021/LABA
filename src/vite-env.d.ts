/// <reference types="vite/client" />

interface Window {
  readonly labaMinutes?: {
    readonly savePdf: (title: string) => Promise<'saved' | 'cancelled' | 'failed'>
  }
}
