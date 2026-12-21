import { DocMessageCollegeModel } from "@typings/DocMessageCollege";
import { omnivox, DownloadResult } from "../puppet";
import { getOmnivoxBaseUrl } from "./LeaDownload";

export function GetDocMessageCollegeModel() {
    return omnivox.postJson<DocMessageCollegeModel>(
        '/Mobl/DocMessageCollege/GetDefaultModel',
        {}
    );
}

export function GetContenuDocument(documentId: string, extension: string, fileName: string, documentType: number): Promise<DownloadResult> {
    const baseUrl = getOmnivoxBaseUrl();

    const qs = new URLSearchParams({
        idDocument: documentId,
        extension: extension,
        nomFichier: fileName,
        typeDocument: String(documentType),
    });

    return omnivox.download(`${baseUrl}/Mobl/DocMessageCollege/GetContenuDocument?${qs.toString()}`);
}
