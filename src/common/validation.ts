import { z } from "zod";

export const termIdSchema = z.string()
    .regex(/^\d{5}$/, {
        message: "term_id must be a 5-digit string in YYYYN format (4-digit year + cycle number, e.g. '20263'). Use get-terms to find valid term IDs.",
    })
    .describe("Academic term ID in YYYYN format (e.g. '20263').");

export const messageIdSchema = z.uuid({
    message: "message_id must be a valid UUID v4 (e.g. 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx'). Use get-mio-messages to find message IDs.",
}).toUpperCase().describe("MIO message ID (UUID, not a number) from get-mio-messages.");

export const recipientIdSchema = z.uuid({
    message: "recipient_id must be a valid UUID v4 (e.g. 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx'). Use get-teachers, get-course-people or search-people to find recipient IDs.",
});

export const mioAttachmentIdsSchema = z.array(z.string()).max(10).optional().default([])
    .describe("attachment_id values from upload-mio-attachment, 10 at most. An attachment_id works for one message.");

export const assignmentIdSchema = z.uuid({
    message: "assignment_id must be a valid UUID (e.g. 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx'). Use get-course-assignments to find assignment IDs.",
}).describe("Assignment ID (UUID) from get-course-assignments.");

export const assignmentFileIdSchema = z.uuid({
    message: "file_id must be a valid UUID (e.g. 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx'). Use get-assignment-detail to find file IDs.",
}).describe("Assignment file ID (UUID) from get-assignment-detail — a teacher document, student submission, or corrected copy.");

export const courseIdSchema = z.string().refine(
    (val) => val.includes("."),
    {
        message: "course_id must be the full ID including the group number (e.g. '2433C5EM.1012'), not just the course code. Use get-courses-summary to find full course IDs.",
    }
).describe("Full course ID including group number (e.g. '2433C5EM.1012'). Always required, even for document and assignment downloads where the item ID alone looks sufficient.");
