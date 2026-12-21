import { dropFolderPath, MioAttachmentError, uploadAttachment } from "@common/mioAttachments";
import { formatBytes } from "@common/transformHelpers";
import { mcpServer } from "src/mcp/server";
import { z } from "zod";

const input = z.object({
    filename: z.string().describe("Name of the file as it appears in the uploads folder of the server's data folder. The recipient sees a simplified name: Omnivox removes accents, apostrophes and parentheses and turns spaces into underscores."),
});

mcpServer.registerTool('upload-mio-attachment',
    {
        title: 'Upload MIO Attachment',
        description: "Upload a file to MIO and get its attachment_id, to pass to send-mio-message or reply-mio-message. The file has to be in the uploads folder of the server's data folder first. If you cannot put it there, POST it to the server at /mio/attachments?filename=<name> as the raw body, with the access key. Guide: https://github.com/Beat-YT/omnivox-mcp/wiki/MIO-Attachments",
        inputSchema: input,
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
        },
    },
    async (args) => {
        try {
            const attachment = await uploadAttachment(dropFolderPath(args.filename), args.filename);
            const size = formatBytes(attachment.TailleOctet);
            const text = [
                `# Attachment uploaded: ${attachment.NomFichier}`,
                `- attachment_id: ${attachment.IDFichierAttachement}`,
                size && `- Size: ${size}`,
            ].filter(Boolean).join('\n');

            return { content: [{ type: 'text', text }] };
        } catch (err) {
            if (!(err instanceof MioAttachmentError)) throw err;
            return { content: [{ type: 'text', text: err.message }], isError: true };
        }
    }
);
