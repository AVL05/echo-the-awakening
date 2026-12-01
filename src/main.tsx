import { createRoot } from 'react-dom/client';
import Root from './Root';
import { syncDocument } from './i18n/document';
import './style.css';

syncDocument();
createRoot(document.getElementById('root')!).render(<Root />);
