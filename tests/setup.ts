import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import { installChrome } from './chrome';

beforeEach(() => {
  installChrome();
  location.hash = '';
});
afterEach(cleanup);
