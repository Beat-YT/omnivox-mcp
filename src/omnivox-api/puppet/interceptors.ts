import { Page } from "puppeteer";

export async function setupPageInterceptors(page: Page) {
    await page.setRequestInterception(true);

    page.on("request", req => {
        const lowerUrl = req.url().toLowerCase();

        if (lowerUrl.includes("savelogjs") || lowerUrl.includes("analytics") || 
            lowerUrl.includes("envoiestatistique") || lowerUrl.includes("envoiestatprotocoleexterne")) {
            req.respond({
                status: 200,
                contentType: "application/json; charset=utf-8",
                body: JSON.stringify('OK')
            });
            return;
        }

        if (lowerUrl.includes("omnigarder")) {
            req.respond({
                status: 200,
                contentType: "application/json; charset=utf-8",
                body: JSON.stringify({})
            });
            return;
        }

        if (lowerUrl.includes("envoistatistique")) {
            req.respond({
                status: 200,
                contentType: "application/json; charset=utf-8",
                body: JSON.stringify(true)
            });
            return;
        }

        req.continue();
    });
}
