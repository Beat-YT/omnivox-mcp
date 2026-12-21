import { DownloadResult, omnivox } from "../puppet";
import { BuildGradesUrl, BuildServiceAutoLoginUrl } from "./AutoLoginWeb";
import { Readable } from 'node:stream';

/**
 * Retrieves the progression chart as a PDF.
 * I guess this still isnt scraping, cause scraping would like be reading the page html and extracting stuff but...
 * this is like, only a pdf screenshot, so not real scraping. lol ツ
 * 
 * @param lang The language of the chart.
 * @param withPrealable Whether to include the prealable in the pdf.
 * @returns A promise that resolves to the downloaded PDF.
 */
export async function GetGrchProgressionChartPdf(lang: 'ANG' | 'FRA' = 'ANG', withPrealable: boolean = true): Promise<DownloadResult> {
    await omnivox.assertLoggedIn();

    const browser = (await omnivox.page()).browser();
    const page = await browser.newPage();

    try {
        // GrilleImp.ovx calls window.print() on load, which opens a modal print preview and blocks page.pdf()
        await page.evaluateOnNewDocument(() => { window.print = () => { }; });

        const { url } = await BuildServiceAutoLoginUrl('grch'); // get a autologin url to the notefinales page.
        await page.goto(url, { waitUntil: 'load' });

        // class: lien-imprimer-container
        await page.waitForSelector('.lien-imprimer-container a', { timeout: 5000 }).catch(() => {});

        const location = new URL(page.url());
        if (!location.pathname.startsWith('/estd/grch')) {
            throw new Error(`Omnivox did not open the progression chart page, it landed on ${location.host}${location.pathname} instead. Nothing was downloaded.`);
        }

        // get the printer version
        const strInfosHoraire = withPrealable ? ';TableauResume;Prealable' : ';TableauResume';
        await page.goto(`${location.origin}/estd/grch/GrilleImp.ovx?strInfosHoraire=${strInfosHoraire}&L=${lang}`, { waitUntil: 'load' });

        // get the capture
        const pdf = await page.pdf({ format: 'A4', landscape: false, margin: { top: '0.2in', bottom: '0.2in', left: '0.2in', right: '0.2in' } }); // take a capture of the page

        return {
            body: Readable.from(Buffer.from(pdf)),
            contentDisposition: 'attachment; filename="progression-chart.pdf"',
            contentType: 'application/pdf',
            filename: 'progression-chart.pdf',
        };
    } finally {
        await page.close();
    }
}