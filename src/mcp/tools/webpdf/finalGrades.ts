import { saveDownload } from "src/common/downloads";
import { mcpServer } from "src/mcp/server";
import { getServerUrl, isLinksEnabled } from "src/common/transportMode";
import { createWebToken } from "src/security/omniWebToken";
import { GetCvirNotesPdf } from "src/omnivox-api/requests/CvirNotes";
import { z } from "zod";
import { omnivox } from "src/omnivox-api/puppet";

const input = z.object({
    lang: z.enum(['ANG', 'FRA']).default('ANG').describe('The language of the final grades PDF. ANG for English, FRA for French.'),
});

mcpServer.registerTool('download-grades-transcript',
    {
        title: 'Download Grades Transcript',
         description: [
            "Generates and downloads the student's Omnivox final grades PDF ('Final grades and R score', relevé de notes).",
            'It lists every final grade posted to date, with class average, R score per course, credits and semester, plus the program and global R score (cote R).',
            'One row per attempt: a course failed and retaken appears twice, and the failed attempt stays.',
            'The fail remark and the R score are sparse columns, so keep the rows aligned when extracting the table: a failed course has a grade under 60.',
            'A grade posted recently can have no R score yet. Courses in progress are not listed.',
            'The grades and R scores on it are the real, final ones. The PDF is marked unofficial only because it is not a certified copy: when something requires one, the student gets the bulletin from Omnivox themselves.',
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
