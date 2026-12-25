import { GetAbsencesSommaireModel, GetDefaultModel } from "@api/Lea";
import { changesBullet, computeDelta, flattenSnapshot, itemDeltaText } from "@common/deltaTracker";
import { CourseItem } from "@schemas/courses";
import { transformCoursesSummary } from "@transformers/courses/summary";
import { termIdSchema } from "@common/validation";
import { DefaultModel } from "@typings/Lea/DefaultModel";
import { mcpServer } from "src/mcp/server";
import { z } from "zod";

const input = z.object({
    term_id: termIdSchema.optional(),
});

mcpServer.registerTool('get-courses-summary',
    {
        title: 'Get Courses Summary',
        description: 'Every course of a term as its Lea page shows it: how many announcements, documents, assignments and evaluations it has, how many of them are unread, and the hours of absence. Also the place to get the course IDs that the other course tools take.',
        inputSchema: input,
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
        },
    },
    async (args) => {
        const model = await GetDefaultModel(args.term_id);
        const summary = transformCoursesSummary(model);
        const absenceHours = await getAbsenceHours(model);

        const snapshot = flattenSnapshot(summary.courses, c => c.id, {
            total_documents: c => c.total_documents ?? 0,
            total_announcements: c => c.total_announcements ?? 0,
            total_assignments: c => c.total_assignments ?? 0,
            total_evals: c => c.total_evals ?? 0,
            unread_documents: c => c.unread_documents ?? 0,
            unread_announcements: c => c.unread_announcements ?? 0,
            unread_assignments: c => c.unread_assignments ?? 0,
            unread_grades: c => c.unread_grades ?? 0,
        });
        const deltas = computeDelta(`get-courses-summary:${summary.term_id}`, snapshot);
        const dt = itemDeltaText(deltas, m => m.replace(/_/g, ' '));

        const header = `# Courses — term ${summary.term_id} (${summary.courses.length})`;
        const allCourses = summary.courses.length ? [...formatPage('All courses', addUp(summary.courses), totalHours(summary.courses, absenceHours)), ''] : [];
        const courses = summary.courses.flatMap(c => [
            ...formatPage(`${c.title} (${c.id})`, c, absenceHours?.get(c.id)),
            ...changesBullet(dt?.items[c.id]),
            '',
        ]);

        return {
            content: [{ type: 'text', text: [header, dt?.header, '', ...allCourses, ...courses].filter(l => l != null).join('\n') }],
        };
    }
)

/**
 * Hours of absence by course ID. The default model has no absences on a course: Lea's page takes them from the
 * absences module, which is only listed on the entry for all courses. No such module, no hours.
 */
async function getAbsenceHours(model: DefaultModel.ResponseModel) {
    const allCourses = model.ListeCours.find(c => !c.NoCours);
    if (!allCourses?.ListeModulesLea.Absences) return null;

    const absences = await GetAbsencesSommaireModel(model.AnSession);
    return new Map((absences.ListeSommaire ?? []).map(c => [`${c.NoCours}.${c.NoGroupe}`, c.TotalNbHeureAbsence ?? 0]));
}

type Counts = Omit<CourseItem, 'id' | 'title' | 'course_code' | 'group'>;

/** A Lea page, the same for one course and for all of them: a count per module, with the unread ones */
function formatPage(heading: string, c: Counts, absenceHours?: number | null) {
    const count = (total?: number, unread?: number) => `${total ?? 0}${unread ? ` (${unread} unread)` : ''}`;

    const lines = [
        `## ${heading}`,
        `- Announcements: ${count(c.total_announcements, c.unread_announcements)}`,
        `- Documents: ${count(c.total_documents, c.unread_documents)}`,
        `- Assignments: ${count(c.total_assignments, c.unread_assignments)}`,
        `- Evaluations: ${count(c.total_evals, c.unread_grades)}`,
    ];

    if (absenceHours != null) {
        lines.push(`- Absences: ${absenceHours}h`);
    }

    return lines;
}

/** The counts of the page for all courses, added up from the courses listed so that both always agree */
function addUp(courses: CourseItem[]): Counts {
    const sum = (key: keyof Counts) => courses.reduce((total, c) => total + (c[key] ?? 0), 0);

    return {
        total_announcements: sum('total_announcements'),
        unread_announcements: sum('unread_announcements'),
        total_documents: sum('total_documents'),
        unread_documents: sum('unread_documents'),
        total_assignments: sum('total_assignments'),
        unread_assignments: sum('unread_assignments'),
        total_evals: sum('total_evals'),
        unread_grades: sum('unread_grades'),
    };
}

function totalHours(courses: CourseItem[], absenceHours: Map<string, number> | null) {
    if (!absenceHours) return null;

    const hours = courses.reduce((total, c) => total + (absenceHours.get(c.id) ?? 0), 0);
    return Math.round(hours * 100) / 100;
}
