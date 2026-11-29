import { localeBlocks, localeString, localeText } from "./locale";
import { emailTemplate, legalDoc, podcast, product } from "./documents";
import { copyTypes } from "./copy";

export const schemaTypes = [localeString, localeText, localeBlocks, ...copyTypes, emailTemplate, legalDoc, podcast, product];
