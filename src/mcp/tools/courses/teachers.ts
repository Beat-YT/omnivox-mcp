import { GetEnseignantsSommaireModel, GetSitesWebSommaireModel } from "@api/Lea";
import { getDefaultTermId } from "@common/omnivoxHelper";
import { courseIdSchema, termIdSchema } from "@common/validation";
import { mcpServer } from "src/mcp/server";
import { z } from "zod";

const input = z.object({
    term_id: termIdSchema.optional(),
    course_id: courseIdSchema
        .describe("Filters to only list the teachers of this course when specified. Full course ID including group number.")
        .optional(),
});

mcpServer.registerTool('get-teachers',
    {
        title: 'Get Teachers',
        description: "List the student's teachers for a term with the courses each one teaches, department, office, phone, and the MIO ID to use as recipient_id in send-mio-message.",
        inputSchema: input,
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
        },
    },
    async (args) => {
        const term = args.term_id || await getDefaultTermId();
        const [summary, sites] = await Promise.all([
            GetEnseignantsSommaireModel(term),
            GetSitesWebSommaireModel(term),
        ]);

        const teachers = (summary.ListeSommaire ?? [])
            .map(t => {
                const oid = t.OID.toLowerCase();
                const site = (sites.ListeInfosSitesWeb ?? []).find(s => s.OidProf.toLowerCase() === oid);
                const courses = (site?.ListeInfosCoursGroupe ?? []).map(c => ({ id: `${c.NoCours}.${c.NoGroupe}`, name: c.NomCours }));
                return { ...t, oid, courses };
            })
            .filter(t => !args.course_id || t.courses.some(c => c.id === args.course_id));

        const lines = [
            `# Teachers (${teachers.length})`,
            args.course_id ? `Term ${term}, course ${args.course_id}` : `Term ${term}`,
        ];
        if (!teachers.length) lines.push('', args.course_id ? 'No teacher found for this course.' : 'No teachers for this term.');

        for (const t of teachers) {
            lines.push('', `## ${`${t.Prenom} ${t.Nom}`.trim()}`);
            for (const c of t.courses) lines.push(`- Course: ${c.name} (${c.id})`);
            if (t.NomDepartement) lines.push(`- Department: ${t.NomDepartement}`);
            if (t.EmplacementBureau) lines.push(`- Office: ${t.EmplacementBureau}`);
            if (t.NoTelephone) lines.push(`- Phone: ${t.NoTelephone}`);
            lines.push(t.DesactiverMIO === 'N' ? `- MIO ID: ${t.oid}` : '- MIO: disabled');
        }

        return { content: [{ type: 'text', text: lines.join('\n') }] };
    }
);
