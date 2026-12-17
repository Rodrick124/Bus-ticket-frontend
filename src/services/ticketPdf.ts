// Builds the ticket or reservation as a PDF in the browser. jsPDF is large, so it loads only when
// someone downloads a file.

export interface PdfLine {
  label: string;
  value: string;
}

export interface TicketPdf {
  fileName: string;
  title: string;
  subtitle: string;
  reference: { label: string, value: string };
  lines: PdfLine[];
  /** The QR code on the page, copied into the file. */
  qr: SVGSVGElement | null;
  footer: string[];
}

const MARGIN = 18;
const PAGE_WIDTH = 210;
const QR_SIZE = 46;

/** Draw an SVG on a canvas and return it as a PNG. */
async function svgToPng(svg: SVGSVGElement, size = 512): Promise<string> {
  const markup = new XMLSerializer().serializeToString(svg);
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = reject;
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, size, size);
    context.drawImage(image, 0, 0, size, size);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function downloadTicketPdf(ticket: TicketPdf) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  const textWidth = PAGE_WIDTH - MARGIN * 2 - QR_SIZE - 8;

  pdf.setFillColor(11, 79, 60);
  pdf.rect(0, 0, PAGE_WIDTH, 30, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(20);
  pdf.text(ticket.title, MARGIN, 19);

  pdf.setTextColor(20, 30, 40);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(12);
  let y = 42;
  for (const line of pdf.splitTextToSize(ticket.subtitle, PAGE_WIDTH - MARGIN * 2)) {
    pdf.text(line, MARGIN, y);
    y += 6;
  }

  y += 4;
  pdf.setFontSize(10);
  pdf.setTextColor(90, 100, 110);
  pdf.text(ticket.reference.label, MARGIN, y);
  pdf.setFont('courier', 'bold');
  pdf.setFontSize(22);
  pdf.setTextColor(20, 30, 40);
  pdf.text(ticket.reference.value, MARGIN, y + 10);

  if (ticket.qr) {
    const png = await svgToPng(ticket.qr);
    pdf.addImage(png, 'PNG', PAGE_WIDTH - MARGIN - QR_SIZE, y - 6, QR_SIZE, QR_SIZE);
  }

  y += 24;
  for (const { label, value } of ticket.lines) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(90, 100, 110);
    pdf.text(label, MARGIN, y);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.setTextColor(20, 30, 40);
    const wrapped: string[] = pdf.splitTextToSize(value, textWidth);
    pdf.text(wrapped, MARGIN, y + 5.5);
    y += 9 + wrapped.length * 5.5;
  }

  y += 4;
  pdf.setDrawColor(200, 205, 210);
  pdf.line(MARGIN, y, PAGE_WIDTH - MARGIN, y);
  y += 8;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(90, 100, 110);
  for (const note of ticket.footer) {
    const wrapped: string[] = pdf.splitTextToSize(note, PAGE_WIDTH - MARGIN * 2);
    pdf.text(wrapped, MARGIN, y);
    y += wrapped.length * 4.5 + 2;
  }

  pdf.save(ticket.fileName);
}
