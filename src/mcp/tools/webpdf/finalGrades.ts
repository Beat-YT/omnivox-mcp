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
         description: [
            "Downloads the student's unofficial Omnivox transcript ('Final grades and R score', relevé de notes) as a PDF.",
            'It lists every final grade posted to date, including failed attempts, with class average, R score per course, credits and semester, plus the program and global R score (cote R).',
            'The official transcript is protected in Omnivox and can only be opened by the student.',
            'Use for: any question about past grades, failed courses, or R score.',
            'Do not use for: courses left to take, course selection or prerequisites (use download-progression-chart), or running grades in current courses (Léa).',
        ].join(' '),
        inputSchema: input,
        annotations: {
            destructiveHint: false,
        },
    },
    async (input) => {
        if (isLinksEnabled()) {
            const token = createWebToken({ type: 'grades', lang: input.lang });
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
