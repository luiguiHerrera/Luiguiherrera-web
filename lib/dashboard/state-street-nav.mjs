const MONTHS = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
export function sourceDate(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  let match = /^(\d{2})-([A-Z][a-z]{2})-(\d{4})$/.exec(String(value));
  if (match && MONTHS[match[2]]) return `${match[3]}-${MONTHS[match[2]]}-${match[1]}`;
  match = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/.exec(String(value));
  if (match && MONTHS[match[1]]) return `${match[3]}-${MONTHS[match[1]]}-${match[2].padStart(2, '0')}`;
  return null;
}
export async function parseStateStreetNav(buffer, ticker = 'SPY') {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.getWorksheet('navhist');
  if (!sheet || String(sheet.getCell('B2').value).replace(/[®™]/g, '').trim() !== ticker) throw new Error(`Unexpected ${ticker} workbook`);
  const headers = ['Date', 'NAV', 'Shares Outstanding', 'Total Net Assets'];
  if (headers.some((header, i) => sheet.getRow(4).getCell(i + 1).value !== header)) throw new Error('SPY schema changed');
  const rows = [];
  sheet.eachRow((row, i) => {
    if (i <= 4) return;
    const date = sourceDate(row.getCell(1).value);
    if (date) rows.push({ date, nav: row.getCell(2).value, shares: row.getCell(3).value, assets: row.getCell(4).value });
  });
  return rows;
}
