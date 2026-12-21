import { GetMessage, SetMessageLu } from "@api/Mio";
import { messageIdSchema } from "@common/validation";
import { messageDetailToText } from "@transformers/mio/messages";
import { mcpServer } from "src/mcp/server";
import { z } from "zod";

const input = z.object({
    message_id: messageIdSchema.describe('The MIO message ID to read'),
    mark_read: z.boolean().optional().describe('Mark the message as read (sends a read receipt to the sender). Defaults to false.'),
});

mcpServer.registerTool('read-mio-message',
    {
        title: 'Read MIO Message',
        description: "Read one MIO message in full, from any folder: body as plain text (cut after 10,000 characters), attachments with the IDs get-mio-attachment-link needs, and the message it replies to. For a message the student sent, also gives each recipient's read receipt.",
        inputSchema: input,
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
        },
    },
    async (args) => {
        const data = await GetMessage(args.message_id);
        const msg = data.MioMessage;

        if (!msg?.Id) {
            return { content: [{ type: 'text', text: `Message not found: ${args.message_id}` }], isError: true };
        }

        if (args.mark_read && msg.Unread) {
            await SetMessageLu(msg.Id, msg.MioEnvoi);
        }

        return {
            content: [{ type: 'text', text: messageDetailToText(msg) }],
        };
    }
);
