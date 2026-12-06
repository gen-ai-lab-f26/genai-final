// node svg2pdf.mjs out.pdf page1.svg page2.svg ... — prints SVG pages to a US-letter PDF.
import { chromium } from 'playwright';
import { readFileSync } from 'fs';
const [out, ...svgs] = process.argv.slice(2);
const html = `<!doctype html><style>@page{size:8.5in 11in;margin:0}body{margin:0}
.p{width:8.5in;height:11in;page-break-after:always;overflow:hidden}.p svg{width:100%;height:100%}</style>` +
  svgs.map(f => `<div class="p">${readFileSync(f, 'utf8').replace(/<\?xml[^>]*>/, '')}</div>`).join('');
const b = await chromium.launch();
const pg = await b.newPage();
await pg.setContent(html);
await pg.pdf({ path: out, width: '8.5in', height: '11in', printBackground: true });
await b.close();
