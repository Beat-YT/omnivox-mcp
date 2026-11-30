import { GetCoursePeople } from "@api/MioWeb";
import { PeopleSearchResponseSchema } from "@schemas/mio/people.schema";
import { transformPeopleSearch } from "@transformers/mio/people";
import { courseIdSchema } from "@common/validation";
import { mcpServer } from "src/mcp/server";
import { z } from "zod";

const input = z.object({
    course_id: courseIdSchema,
});

mcpServer.registerTool('get-course-people',
    {
        title: 'Get Course People',
        description: 'List teachers and students for a specific course (max 75 results). Returns recipient IDs usable with send-mio-message.',
        inputSchema: input,
        outputSchema: PeopleSearchResponseSchema,
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
        },
    },
    async (args) => {
        try {
            const raw = await GetCoursePeople(args.course_id);
            const result = transformPeopleSearch(raw);

            const teachers = result.results.filter(p => p.type === 'teacher');
            const students = result.results.filter(p => p.type !== 'teacher');

            const lines = [`# People in ${args.course_id} (${result.results.length})`];

            if (teachers.length) {
                lines.push('', `## Teachers (${teachers.length})`);
                lines.push(...teachers.map(p => `- ${p.name} (ID: ${p.id})`));
            }

            lines.push('', `## Students (${students.length})`);
            lines.push(...students.map(p => `- ${p.name} (ID: ${p.id})`));

            return {
                content: [{ type: 'text', text: lines.join('\n') }],
                structuredContent: result,
            };
        } catch (e) {
            console.error('Error in get-course-people:', e);
            return {
                content: [
                    {
                        type: 'text',
                        text: 'get-course-people failed. To find a teacher, use get-course-info and get-teachers tools in parallel, for finding students, use search-people with the student name if known.',
                        annotations: { audience: ['assistant'] },
                    },
                ],
                isError: true
            };
        }
    }
);
