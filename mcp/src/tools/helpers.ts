/** Shared plumbing for tool handlers. */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

/** MCP tool results carry text content; ours is always JSON. */
export const json = (payload: unknown, isError = false) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 1) }],
  ...(isError ? { isError: true as const } : {}),
});

/** Turn a thrown error into a tool result rather than a transport-level failure, so the
 *  agent can read what went wrong and correct its arguments. */
export const fail = (error: unknown) => json({ error: error instanceof Error ? error.message : String(error) }, true);

/** Drop undefined entries so they don't serialize as noise. */
export const compact = <T extends Record<string, any>>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/**
 * Register a tool whose errors become readable JSON results. The specs parse
 * `data.error`, which the SDK's default text error would not produce.
 *
 * An argument the tool does not have is refused. Dropped in silence, `monster: 20925` in place
 * of `target.monsterId` answers for another monster, and nothing in the reply says so.
 */
export function registerJsonTool<A>(
  server: McpServer,
  name: string,
  config: Parameters<McpServer['registerTool']>[1],
  handler: (args: A) => unknown | Promise<unknown>,
): void {
  const strict = { ...config, inputSchema: z.strictObject((config.inputSchema ?? {}) as z.ZodRawShape) };
  server.registerTool(name, strict as any, (async (args: A) => {
    try {
      return await handler(args);
    } catch (error) {
      return fail(error);
    }
  }) as any);
}

/** The argument that asks for the tournament's rules, wherever a tool can answer under both. */
export const rosFlag = z.boolean().optional().describe('true = regras do modo ROS (RO Stars): só o que a loja do torneio vende, com preço e limite de compra.');

/** The paginated envelope every search tool returns, including the "there's more" hint. */
export const paged = <T, R>(key: string, total: number, rows: T[], offset: number, map: (row: T) => R) => {
  const shown = rows.length;
  const rest = total - offset - shown;
  return {
    total,
    shown,
    offset,
    [key]: rows.map(map),
    ...(rest > 0 ? { hint: `Mais ${rest} resultados: use offset=${offset + shown}.` } : {}),
  };
};
