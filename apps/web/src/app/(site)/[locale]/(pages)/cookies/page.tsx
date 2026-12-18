import { legalPage } from '../../../../../components/legal/LegalPage';

// Cookies and storage in the browser (docs/spec.md, decisions of 2 December 2026).
const { generateMetadata, Page } = legalPage('cookies');

export { generateMetadata };
export default Page;
