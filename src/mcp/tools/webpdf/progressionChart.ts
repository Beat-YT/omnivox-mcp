import { saveDownload } from "src/common/downloads";
import { mcpServer } from "src/mcp/server";
import { getServerUrl, isLinksEnabled } from "src/common/transportMode";
import { createWebToken } from "src/security/omniWebToken";
import { GetCvirNotesPdf } from "src/omnivox-api/requests/CvirNotes";
import { z } from "zod";
import { GetGrchProgressionChartPdf } from "src/omnivox-api/requests/GRChart";

const input = z.object({
    lang: z.enum(['ANG', 'FRA']).default('ANG').describe('The language of the chart. ANG for English, FRA for French.'),
    withPrealable: z.boolean().default(true).describe('Whether to include the full list of prerequisite courses in the chart.'),
});

mcpServer.registerTool('download-progression-chart',
    {
        title: 'Download Progression Chart',
        description: [
            "Downloads the authenticated student's Omnivox progression chart (grille de cheminement) as a PDF, generated fresh on each call.",
            'It lists every course in the program with its status (passed with final grade, in progress, selected for next session, to do), the program the student is enrolled in, plus prerequisite rules and a summary of course counts.',
            'A course passed on a retake shows only as passed: failed attempts are on the final grades PDF, not here.',
            'The grid columns are the term the program plans each course in, not when the student takes it, and the chart does not say in which term a course is offered.',
            'A course selected for next session can have a prerequisite that is still in progress.',
            'The first pages are a grid whose layout is lost in plain text, so view them as an image when possible.',
            'Use for: courses left to graduate, final grade in a completed course, course selection for next session (choix de cours), prerequisite checks, and options for elective slots.',
            'Do not use for: weekly schedule (horaire), running grades in current courses (Léa), the final grades PDF (relevé de notes), or failed attempts and R score (use download-grades-transcript).',
    ].join(' '),
        inputSchema: input,
        annotations: {
            destructiveHint: false,
        },
    },
    async (input) => {
        if (isLinksEnabled()) {
            const token = createWebToken({ type: 'grades', lang: input.lang, withPrealable: input.withPrealable });
            const url = `${getServerUrl()}/download/chartspdf?token=${token}`;
            return {
                content: [{ type: 'text', text: `Download link (expires in 15 minutes): ${url}` }],
            };
        }

        const notesPdf = await GetGrchProgressionChartPdf(input.lang, input.withPrealable);
        const filePath = await saveDownload(notesPdf, 'progression-chart.pdf');

        return {
            content: [{
                type: 'text',
                text: `File saved to: ${filePath}`,
            }],
        };
    }
);
