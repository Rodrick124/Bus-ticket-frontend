// Files the browser makes and hands to the person: documents, reports.

/** Saves a file. Browsers that can show it, such as a PDF, may open it instead. */
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Give the browser time to start the download before the address stops working.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const cell = (value: string | number) => {
  const text = String(value);
  // A cell that starts like a formula would run in a spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(text) && typeof value === 'string' ? `'${text}` : text;
  return /[",\n\r;]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/**
 * A CSV file, with a byte order mark so Excel reads accented letters correctly. The first row is
 * the headings.
 */
export const toCsv = (rows: (string | number)[][]) =>
  new Blob([`\uFEFF${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`], {
    type: 'text/csv;charset=utf-8',
  });
