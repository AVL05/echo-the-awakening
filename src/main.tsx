import { createRoot } from 'react-dom/client';
import App from './App';
import { syncDocument } from './i18n/document';
import './style.css';

syncDocument();
createRoot(document.getElementById('root')!).render(<App />);
