import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { installDocumentTitleGuard } from './lib/core/titleGuard';

installDocumentTitleGuard('LinkEarn — URL Shortener & Publisher Rewards Platform', 'LinkEarn');

createRoot(document.getElementById('root')!).render(<App />);

