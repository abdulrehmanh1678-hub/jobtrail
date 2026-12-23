import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../ui/base.css';
import './board.css';
import { Board } from './Board';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Board />
  </StrictMode>,
);
