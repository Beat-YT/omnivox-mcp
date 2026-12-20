import { DownloadResult, omnivox } from "../puppet";
import { BuildGradesUrl } from "./AutoLoginWeb";
import { Readable } from 'node:stream';

export async function GetCvirNotesPdf(lang: 'ANG' | 'FRA' = 'ANG'): Promise<DownloadResult> {
    const browser = (await omnivox.page()).browser();
    const page = await browser.newPage();

    try {
        const url = await BuildGradesUrl(lang); // get a autologin url to the notefinales page.
        await page.goto(url, { waitUntil: 'load' });

        const location = new URL(page.url());
        if (!location.pathname.startsWith('/cvir/note/')) {
            throw new Error(`Omnivox did not open the grades page, it landed on ${location.host}${location.pathname} instead. Nothing was downloaded.`);
        }

        const pdf = await page.pdf({ format: 'A4', landscape: true }); // take a capture of the page

        return {
            body: Readable.from(Buffer.from(pdf)),
            contentDisposition: 'attachment; filename="grades-transcript.pdf"',
            contentType: 'application/pdf',
            filename: 'grades-transcript.pdf',
        };
    } finally {
        await page.close();
    }
}