import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Solo } from './Solo';
import './styles.css';

createRoot(document.getElementById('root') as HTMLElement).render(<StrictMode><Solo portrait={(l) => `/figure/${l}/portrait.jpg`} /></StrictMode>);
