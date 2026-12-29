import React from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/ibm-plex-sans-kr/400.css'
import '@fontsource/ibm-plex-sans-kr/500.css'
import '@fontsource/ibm-plex-sans-kr/700.css'
import Laba from './Laba'
import './styles.css'
import './account.css'
import './sidebar.css'
import './topbar.css'
import './archive.css'

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Laba />
  </React.StrictMode>,
)
