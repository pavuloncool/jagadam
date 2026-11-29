import { localeBlocks, localeString, localeText } from "./locale";
import { emailTemplate, legalDoc, podcast, product, uiString } from "./documents";
import { copyTypes } from "./copy";

// uiString: stare pojedyncze teksty, zostają tylko do końca migracji na „Teksty stron” (copyTypes).
export const schemaTypes = [localeString, localeText, localeBlocks, ...copyTypes, uiString, emailTemplate, legalDoc, podcast, product];
