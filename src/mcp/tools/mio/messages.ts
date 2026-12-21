import { GetLatestMessages, GetMessages } from "@api/Mio";
import { messageIdSchema } from "@common/validation";
import { messageToText, messagesMetaToText } from "@transformers/mio/messages";
import { mcpServer } from "src/mcp/server";
import { z } from "zod";

const input = z.object({
    folder_id: z.string().optional().describe('Folder ID string constant such as SEARCH_FOLDER_MioRecu (inbox) or SEARCH_FOLDER_MioEnvoye (sent). Use get-mio-folders to discover them. Defaults to inbox.'),
    last_id: messageIdSchema.optional().describe('Last message ID for pagination, omit to get latest messages'),
    count: z.number().optional().describe('Number of messages to fetch (default 21, max 100)'),
});

mcpServer.registerTool('get-mio-messages',
    {
        title: 'Get MIO Messages',
        description: 'List the latest messages of a MIO folder with a preview of each. Listing does not mark anything as read. In the sent folder each message shows its recipients and a read-receipt count, which is how to check whether a message was read. Use read-mio-message for the full body and attachments.',
        inputSchema: input,
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
        },
    },
    async (args) => {
        const folder = args.folder_id || 'SEARCH_FOLDER_MioRecu';
        const count = Math.min(args.count || 21, 100);

        const data = args.last_id
            ? await GetMessages(folder, args.last_id, count)
            : await GetLatestMessages(folder, count);

        const lines = (data.ListeMessages ?? []).map(m => messageToText(m));

        return {
            content: [
                { type: 'text', text: `${messagesMetaToText(data)}\n\n${lines.join('\n\n')}` },
            ],
        };
    }
);
