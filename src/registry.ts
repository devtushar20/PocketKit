import type { Category, Tool } from './types';
import { imageCompress } from './tools/image-compress';
import { pdfMerge } from './tools/pdf-merge';
import { jsonStudio } from './tools/json-studio';
import { imageConvert, imageResize } from './tools/images';
import { pdfSplit } from './tools/pdf-split';
import { passwordGenerator } from './tools/password-generator';
import { hashGenerator } from './tools/hash-generator';
import { regexTester } from './tools/regex-tester';
import { base64 } from './tools/base64';
import { wordCounter } from './tools/word-counter';
import { imagesToPdf } from './tools/images-to-pdf';
import { textDiff } from './tools/text-diff';
import { jwtDecoder } from './tools/jwt-decoder';
import { urlCodec } from './tools/url-codec';
import { caseConverter } from './tools/case-converter';
import { uuidGenerator } from './tools/uuid-generator';
import { speechToText } from './tools/speech-to-text';
import { imageCaption } from './tools/image-caption';
import { summarizer } from './tools/summarizer';
import { colorConverter } from './tools/color-converter';
import { timestampConverter } from './tools/timestamp-converter';
import { loremGenerator } from './tools/lorem-generator';
import { lineTools } from './tools/line-tools';
import { jsonCsv } from './tools/json-csv';
import { unitConverter } from './tools/unit-converter';
import { metadataRemover } from './tools/metadata-remover';
import { pdfRotate } from './tools/pdf-rotate';
import { qrGenerator } from './tools/qr-generator';
import { pdfWatermark, pdfPageNumbers } from './tools/pdf-stamp';
import { pdfOptimize } from './tools/pdf-optimize';
import { imageCrop } from './tools/image-crop';
import { markdownPreview } from './tools/markdown-preview';
import { imageRotate } from './tools/image-rotate';
import { imagePalette } from './tools/image-palette';
import { baseConverter } from './tools/base-converter';
import { timerStopwatch, pomodoro } from './tools/timers';
import { percentageCalculator, tipCalculator, emiCalculator, dateDiff } from './tools/calculators';
import { slugGenerator } from './tools/slug-generator';
import { randomPicker } from './tools/random-picker';
import { faviconGenerator } from './tools/favicon-generator';
import { markdownEditor } from './tools/markdown-editor';
import { csvViewer } from './tools/csv-viewer';
import { sqlFormatter } from './tools/sql-formatter';
import { excelViewer } from './tools/excel-viewer';
import { pdfProtect } from './tools/pdf-protect';
import { pdfUnlock } from './tools/pdf-unlock';
import { pdfDeletePages } from './tools/pdf-delete-pages';
import { pdfReorder } from './tools/pdf-reorder';
import { pdfCrop } from './tools/pdf-crop';
import { pdfToJpg } from './tools/pdf-to-jpg';
import { pdfToText } from './tools/pdf-to-text';
import { pdfSign } from './tools/pdf-sign';
import { pdfAnnotate } from './tools/pdf-annotate';
import { pdfRedact } from './tools/pdf-redact';

// New Images & Media (10)
import { imageFilters } from './tools/image-filters';
import { imageWatermark } from './tools/image-watermark';
import { imageToBase64, base64ToImage } from './tools/image-base64';
import { gifMaker, videoToGif } from './tools/gif-tools';
import { audioConverter, videoCompressor } from './tools/media-av';
import { imageColorPicker, backgroundRemover } from './tools/image-inspect';

// New Developer (10)
import { htmlFormatter, cssFormatter, jsFormatter, xmlFormatter, htmlEntities } from './tools/dev-formatters';
import { jsonSchemaValidator, jsonpathTester, curlConverter, jwtGenerator, cronBuilder } from './tools/dev-tools';

// New Data (10)
import { jsonToXmlTool, xmlToJsonTool, jsonToYamlTool, yamlToJsonTool, excelToCsv, csvToExcel, sqlToCsvTool } from './tools/data-converters';
import { dataDeduplicator, statsCalculator, dataGenerator } from './tools/data-tools';

// New Text (10)
import { findReplace, textCleaner, textRepeater, unicodeConverter, textExtractor } from './tools/text-edit-tools';
import { readingTime, wordFrequency, keywordDensity, textToSpeech, readabilityChecker } from './tools/text-analyze-tools';

// New Business (10)
import {
  profitMargin, gstCalculator, discountCalculator, salesTax,
  breakEven, compoundInterest, salaryCalculator, currencyCalculator,
} from './tools/business-calculators';
import { invoiceGenerator, payslipGenerator } from './tools/business-docs';

// New Security (10)
import { passwordChecker, passwordEntropy, tokenGenerator, certDecoder, secretScanner } from './tools/security-analysis';
import { hmacGenerator, sha3Generator, aesCrypto, rsaKeygen, totpAuthenticator } from './tools/security-crypto';

// To add a tool: create src/tools/<id>.ts exporting a Tool, then list it here.
export const tools: Tool[] = [
  // Images & Media (20)
  imageCompress, imageConvert, imageResize, imageCaption, metadataRemover, imageCrop, imageRotate, imagePalette, faviconGenerator, speechToText,
  imageFilters, imageWatermark, imageToBase64, base64ToImage, gifMaker, videoToGif, audioConverter, videoCompressor, imageColorPicker, backgroundRemover,
  // PDF (17 — completed)
  pdfMerge, pdfSplit, imagesToPdf, pdfRotate, pdfWatermark, pdfPageNumbers, pdfOptimize,
  pdfProtect, pdfUnlock, pdfDeletePages, pdfReorder, pdfCrop, pdfToJpg, pdfToText, pdfSign, pdfAnnotate, pdfRedact,
  // Developer (20)
  jsonStudio, regexTester, base64, jwtDecoder, urlCodec, uuidGenerator, timestampConverter, colorConverter, baseConverter, sqlFormatter,
  htmlFormatter, cssFormatter, jsFormatter, xmlFormatter, jsonSchemaValidator, jsonpathTester, curlConverter, htmlEntities, jwtGenerator, cronBuilder,
  // Data (16)
  jsonCsv, unitConverter, percentageCalculator, dateDiff, csvViewer, excelViewer,
  jsonToXmlTool, xmlToJsonTool, jsonToYamlTool, yamlToJsonTool, excelToCsv, csvToExcel, sqlToCsvTool, dataDeduplicator, statsCalculator, dataGenerator,
  // Text (19)
  wordCounter, textDiff, caseConverter, summarizer, lineTools, loremGenerator, markdownPreview, markdownEditor, slugGenerator,
  findReplace, textCleaner, readingTime, wordFrequency, keywordDensity, textRepeater, unicodeConverter, textToSpeech, textExtractor, readabilityChecker,
  // Business (16)
  qrGenerator, timerStopwatch, pomodoro, tipCalculator, emiCalculator, randomPicker,
  profitMargin, gstCalculator, discountCalculator, salesTax, invoiceGenerator, payslipGenerator, breakEven, compoundInterest, salaryCalculator, currencyCalculator,
  // Security (12)
  passwordGenerator, hashGenerator,
  passwordChecker, passwordEntropy, hmacGenerator, sha3Generator, aesCrypto, rsaKeygen, totpAuthenticator, certDecoder, secretScanner, tokenGenerator,
];

export const categories: Category[] = Array.from(new Set(tools.map((t) => t.category)));

export function getTool(id: string): Tool | undefined {
  return tools.find((t) => t.id === id);
}
