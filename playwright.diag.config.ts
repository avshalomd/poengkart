import base from './playwright.webkit.config';
export default { ...base, testDir: 'web/e2e-diag', retries: 0, workers: 2, reporter: [['list']] as any };
