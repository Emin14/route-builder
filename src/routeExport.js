import { formatRouteText } from './routeModel.js';

export async function buildRouteDocx(state) {
  // Load the Word writer only when a route is downloaded.
  const { Document, LineRuleType, Packer, Paragraph, TextRun } = await import('docx');
  const spacing = { before: 0, after: 0, line: 384, lineRule: LineRuleType.AUTO };
  const runStyle = { font: 'Arial', size: 32, sizeComplexScript: 32 };
  const lines = formatRouteText(state).replace(/\n$/, '').split('\n');
  const document = new Document({
    styles: { default: { document: { run: runStyle, paragraph: { spacing } } } },
    sections: [{
      children: lines.map((text) => new Paragraph({
        spacing,
        children: [new TextRun({ ...runStyle, text })],
      })),
    }],
  });
  return Packer.toBlob(document);
}
