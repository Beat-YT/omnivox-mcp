import { saveDownload } from "src/common/downloads";
import { mcpServer } from "src/mcp/server";
import { getServerUrl, isLinksEnabled } from "src/common/transportMode";
import { createWebToken } from "src/security/omniWebToken";
import { GetCvirNotesPdf } from "src/omnivox-api/requests/CvirNotes";
import { z } from "zod";

const input = z.object({
    lang: z.enum(['ANG', 'FRA']).default('ANG').describe('The language of the transcript. ANG for English, FRA for French.'),
});

mcpServer.registerTool('download-grades-transcript',
    {
        title: 'Download Grades Transcript',
        description: "Retrieve the transcript of grades of the student as a PDF. It includes all final grades for all past terms, it is also known as the 'Final grades and R score' in Omnivox.",
        inputSchema: input,
        annotations: {
            destructiveHint: false,
        },
    },
    async (input) => {
        if (isLinksEnabled()) {
            const token = createWebToken({ type: 'grades-transcript', lang: input.lang });
            const url = `${getServerUrl()}/download/gradespdf?token=${token}`;
            return {
                content: [{ type: 'text', text: `Download link (expires in 15 minutes): ${url}` }],
            };
        }

        const notesPdf = await GetCvirNotesPdf(input.lang);
        const filePath = await saveDownload(notesPdf, 'grades-transcript.pdf');

        return {
            content: [{
                type: 'text',
                text: `File saved to: ${filePath}`,
            }],
        };
    }
);
