import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Unmount components rendered by a test. Tests in Node render nothing, so this does nothing there.
afterEach(() => {
  cleanup();
});
