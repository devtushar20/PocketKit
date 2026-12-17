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

// To add a tool: create src/tools/<id>.ts exporting a Tool, then list it here.
export const tools: Tool[] = [
  imageCompress, imageConvert, imageResize, imageCaption, metadataRemover, qrGenerator, imageCrop, imageRotate, imagePalette, faviconGenerator,
  pdfMerge, pdfSplit, imagesToPdf, pdfRotate, pdfWatermark, pdfPageNumbers, pdfOptimize,
  jsonStudio, regexTester, base64, jwtDecoder, urlCodec, uuidGenerator, timestampConverter, colorConverter, jsonCsv, sqlFormatter, unitConverter, baseConverter, percentageCalculator, dateDiff, emiCalculator,
  wordCounter, textDiff, caseConverter, summarizer, lineTools, loremGenerator, markdownPreview, markdownEditor, slugGenerator,
  csvViewer, excelViewer,
  passwordGenerator, hashGenerator,
  speechToText,
  timerStopwatch, pomodoro, tipCalculator, randomPicker,
];

export const categories: Category[] = Array.from(new Set(tools.map((t) => t.category)));

export function getTool(id: string): Tool | undefined {
  return tools.find((t) => t.id === id);
}
