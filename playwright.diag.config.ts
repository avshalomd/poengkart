import base from './playwright.webkit.config';
export default { ...base, retries: 0, reporter: [['list']] as any };
