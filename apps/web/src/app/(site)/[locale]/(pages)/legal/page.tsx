import { legalPage } from '../../../../../components/legal/LegalPage';

// Working version during the closed beta (docs/spec.md, "décisions étape 15").
const { generateMetadata, Page } = legalPage('legal');

export { generateMetadata };
export default Page;
