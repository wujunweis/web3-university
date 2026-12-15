import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import './style.css'
import App from './App'
import { WalletProvider } from './wallet'

createRoot(document.getElementById('root')!).render(<WalletProvider><App /></WalletProvider>)
